import { computed, ref, watch, type Ref } from 'vue'
import { defineStore } from 'pinia'
import type { RealtimeChannel, RealtimeSystemPayload } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import {
  fromItem,
  toItem,
  toProduct,
  toShoppingFolder,
  toTrip,
  type ItemRow,
  type ItemUpdate,
  type ProductRow,
  type ShoppingFolderRow,
  type TripRow,
} from '@/lib/mappers'
import { readSnapshot, saveSnapshot, whenOnline } from '@/lib/offline'
import { aisleName, guessAisle, isAisleId, type AisleId } from '@/lib/aisles'
import { deletePhoto, newPhotoPath, showPhotoLocally, uploadPhoto } from '@/lib/photos'
import type { Item, Product, ShoppingFolder, Trip } from '@/types'
import { errorText, friendlyError, isNetworkError } from '@/utils/errors'
import { newId } from '@/utils/id'
import { cleanDisplayName, normalizeName } from '@/utils/text'
import { useGroupStore } from './group'
import { useToastStore } from './toast'

export interface NewItem {
  name: string
  /** Null: «General». */
  folderId: string | null
  quantity: number
  note?: string | null
  /** Already shrunk (see shrinkPhoto). */
  photo?: Blob | null
}

/** For edits: a new photo, null to remove it, undefined to leave it as it is. */
export type PhotoChange = Blob | null | undefined

export interface Suggestion {
  product: Product
  /** Already in the pending list, so picking it would be a duplicate. */
  pending: boolean
}

export interface TripSummary {
  trip: Trip
  items: Item[]
}

/** What the database takes for an item (its checks in the schema). */
export const ITEM_NAME_MAX = 80
export const ITEM_NOTE_MAX = 120

/** How far back the history goes. */
const HISTORY_DAYS = 60
/** Tries before saying that a write doesn't reach the server although the phone says it is online. */
const NETWORK_TRIES = 3
/** Wait before trying again, doubled each time after those tries, up to the longest. */
const RETRY_MS = 3_000
const LONGEST_RETRY_MS = 24_000

/** Shown for items without a folder. */
export const GENERAL_FOLDER = 'General'

/** What the device keeps of a group's list to open without connection (see lib/offline). */
interface SavedList {
  items: Item[]
  products: Product[]
  trips: Trip[]
  /** Missing in copies saved before there were folders. */
  folders?: ShoppingFolder[]
}

type WriteRequest = () => PromiseLike<{ error: unknown; status?: number }>

/**
 * Answers that are about this moment, not about the request: the server (or the proxy in front of
 * it) down, or a session whose token ran out and couldn't be renewed yet (401; what someone signed
 * in can't do is a 403). Signing out drops the queue.
 */
const isTemporary = (status?: number) => status !== undefined && [401, 429, 502, 503, 504, 520, 521, 522, 523, 524].includes(status)
/** The row is already there, or the trip already closed: what a write that did arrive leaves behind. */
const isAlreadyDone = (error: unknown) => /duplicate key.*_pkey|trip not found/i.test(errorText(error))
const isTripClosed = (error: unknown) => /trip is closed/i.test(errorText(error))

const byNewest = (a: Item, b: Item) => b.addedAt.localeCompare(a.addedAt)
const isOnList = (item: Item) => item.status === 'pending' || item.status === 'not_found'

function upsert<T extends { id: string }>(list: Ref<T[]>, row: T) {
  const index = list.value.findIndex((x) => x.id === row.id)
  if (index === -1) list.value.push(row)
  else list.value[index] = row
}

/**
 * Every action updates local state first (so the UI reacts instantly) and then writes to
 * Supabase. Realtime echoes the row back to every device, including this one, where
 * upsert() makes the echo a no-op. If a write fails, the store reloads from the server.
 * Without connection, or with one too weak to reach the server, writes wait in order until it
 * comes back (while the app stays open).
 */
export const useListStore = defineStore('list', () => {
  const groupStore = useGroupStore()
  const toast = useToastStore()

  const groupId = ref<string | null>(null)
  const items = ref<Item[]>([])
  const products = ref<Product[]>([])
  const trips = ref<Trip[]>([])
  const folders = ref<ShoppingFolder[]>([])
  /** Writes not saved yet: waiting for the connection, or on their way. */
  const pendingWrites = ref(0)
  /** The phone says it is online, but the writes don't get to the server (a weak signal). */
  const unreachable = ref(false)
  let channel: RealtimeChannel | null = null
  /** The group's list is here, as opposed to still on its way (empty meanwhile). */
  let loaded = false

  // ── Getters ────────────────────────────────────────────────

  /** Everything still to buy, including items someone could not find. */
  const pendingItems = computed(() => items.value.filter(isOnList).sort(byNewest))

  const activeTrips = computed(() => trips.value.filter((t) => !t.finishedAt))

  const myActiveTrip = computed(
    () => activeTrips.value.find((t) => t.memberId === groupStore.currentMemberId) ?? null,
  )

  /** Items currently in anyone's cart. */
  const inCartItems = computed(() => items.value.filter((i) => i.status === 'in_cart'))

  const myCartItems = computed(() =>
    myActiveTrip.value ? inCartItems.value.filter((i) => i.tripId === myActiveTrip.value!.id) : [],
  )

  /** Finished trips that bought something, newest first. */
  const history = computed<TripSummary[]>(() =>
    trips.value
      .filter((t) => t.finishedAt)
      .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
      .map((trip) => ({
        trip,
        items: items.value.filter((i) => i.tripId === trip.id && i.status === 'purchased'),
      }))
      .filter((summary) => summary.items.length > 0),
  )

  /** The group's folders, by name. */
  const sortedFolders = computed(() => [...folders.value].sort((a, b) => a.name.localeCompare(b.name, 'es')))

  /** Where I add by default: the folder I last added something to, while it exists (null: «General»). */
  const myLastFolderId = computed(() => {
    const id = groupStore.members.find((m) => m.id === groupStore.currentMemberId)?.lastShoppingFolderId ?? null
    return id && folders.value.some((f) => f.id === id) ? id : null
  })

  function folderName(id: string | null): string {
    return folders.value.find((f) => f.id === id)?.name ?? GENERAL_FOLDER
  }

  function tripById(id: string | null): Trip | undefined {
    return trips.value.find((t) => t.id === id)
  }

  /** The same product still to buy in that folder: the same thing in another folder is another line. */
  function findPendingDuplicate(name: string, folderId: string | null): Item | undefined {
    const key = normalizeName(name)
    if (!key) return undefined
    return pendingItems.value.find((i) => i.folderId === folderId && normalizeName(i.name) === key)
  }

  function suggest(query: string, folderId: string | null, limit = 5): Suggestion[] {
    const q = normalizeName(query)
    if (!q) return []
    const pendingKeys = new Set(pendingItems.value.filter((i) => i.folderId === folderId).map((i) => normalizeName(i.name)))
    return products.value
      .filter((p) => p.normalizedName.includes(q) && p.normalizedName !== q)
      .sort((a, b) => {
        const aStarts = a.normalizedName.startsWith(q) ? 0 : 1
        const bStarts = b.normalizedName.startsWith(q) ? 0 : 1
        return aStarts - bStarts || b.timesUsed - a.timesUsed
      })
      .slice(0, limit)
      .map((product) => ({ product, pending: pendingKeys.has(product.normalizedName) }))
  }

  // ── Loading & realtime ─────────────────────────────────────

  async function load(gid: string) {
    // The same group again (back online after opening the saved copy): its list stays meanwhile.
    if (gid !== groupId.value) unload()
    groupId.value = gid
    await refresh()
    // Another group was opened meanwhile.
    if (groupId.value === gid) subscribe(gid)
  }

  /** Opening without connection: the list as it was last saved on this device, if it was. */
  function openSaved(gid: string) {
    unload()
    groupId.value = gid
    const saved = groupStore.userId ? readSnapshot<SavedList>(groupStore.userId, `list:${gid}`) : null
    if (!saved) return
    loaded = true
    // Copies saved before there were folders: everything in «General».
    items.value = saved.items.map((i) => ({ ...i, folderId: i.folderId ?? null }))
    products.value = saved.products
    trips.value = saved.trips
    folders.value = saved.folders ?? []
  }

  /**
   * Keeps a copy of the list on the device, once nothing is waiting to be saved: changes still
   * on their way would be lost if the app were closed, so the copy doesn't show them.
   */
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => [items.value, products.value, trips.value, folders.value, pendingWrites.value] as const,
    () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        const gid = groupId.value
        const uid = groupStore.userId
        if (!gid || !uid || !loaded || pendingWrites.value) return
        saveSnapshot(uid, `list:${gid}`, {
          items: items.value,
          products: products.value,
          trips: trips.value,
          folders: folders.value,
        } satisfies SavedList)
      }, 1_000)
    },
    { deep: true },
  )

  /** Stops listening to the current group and drops its data (switching or leaving groups). */
  function unload() {
    if (channel) void supabase.removeChannel(channel)
    channel = null
    loaded = false
    groupId.value = null
    items.value = []
    products.value = []
    trips.value = []
    folders.value = []
  }

  /**
   * Replaces local state with the server's. A snapshot taken while local changes are still
   * on their way would silently undo them (e.g. drop a trip just started, so the app starts
   * a second one), so it first waits for queued writes, and discards the snapshot and tries
   * again if new changes were made while it was being fetched.
   */
  async function refresh() {
    const gid = groupId.value
    if (!gid) return
    for (;;) {
      const seq = writeSeq
      await writes
      const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString()
      const [itemsRes, productsRes, tripsRes, foldersRes] = await Promise.all([
        supabase.from('items').select().eq('group_id', gid).or(`status.neq.purchased,purchased_at.gte."${since}"`),
        supabase.from('products').select().eq('group_id', gid),
        supabase.from('trips').select().eq('group_id', gid).or(`finished_at.is.null,finished_at.gte."${since}"`),
        supabase.from('shopping_folders').select().eq('group_id', gid),
      ])
      // Switched group while loading: this answer belongs to the old one.
      if (groupId.value !== gid) return
      if (itemsRes.error) throw itemsRes.error
      if (productsRes.error) throw productsRes.error
      if (tripsRes.error) throw tripsRes.error
      if (foldersRes.error) throw foldersRes.error
      if (seq !== writeSeq) continue
      loaded = true
      items.value = itemsRes.data.map(toItem)
      products.value = productsRes.data.map(toProduct)
      trips.value = tripsRes.data.map(toTrip)
      folders.value = foldersRes.data.map(toShoppingFolder)
      return
    }
  }

  function subscribe(gid: string) {
    if (channel) void supabase.removeChannel(channel)
    const filter = `group_id=eq.${gid}`
    channel = supabase
      .channel(`list:${gid}`)
      .on<ItemRow>('postgres_changes', { event: 'INSERT', schema: 'public', table: 'items', filter }, (p) =>
        upsert(items, toItem(p.new)),
      )
      .on<ItemRow>('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'items', filter }, (p) =>
        upsert(items, toItem(p.new)),
      )
      // Delete events can't be filtered and only carry the id; unknown ids are simply ignored.
      .on<ItemRow>('postgres_changes', { event: 'DELETE', schema: 'public', table: 'items' }, (p) => {
        if (p.old.id) removeLocal(p.old.id)
      })
      .on<TripRow>('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter }, (p) => {
        if (p.eventType !== 'DELETE') upsert(trips, toTrip(p.new))
      })
      .on<ProductRow>('postgres_changes', { event: '*', schema: 'public', table: 'products', filter }, (p) => {
        if (p.eventType !== 'DELETE') putProduct(toProduct(p.new))
      })
      .on<ShoppingFolderRow>('postgres_changes', { event: 'INSERT', schema: 'public', table: 'shopping_folders', filter }, (p) =>
        upsert(folders, toShoppingFolder(p.new)),
      )
      .on<ShoppingFolderRow>('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shopping_folders', filter }, (p) =>
        upsert(folders, toShoppingFolder(p.new)),
      )
      // As with items, deletes can't be filtered; the items that were in it arrive as updates.
      .on<ShoppingFolderRow>('postgres_changes', { event: 'DELETE', schema: 'public', table: 'shopping_folders' }, (p) => {
        if (p.old.id) folders.value = folders.value.filter((f) => f.id !== p.old.id)
      })
      // Catch up on anything missed before the listeners were live: SUBSCRIBED also fires after a
      // reconnect (phone back from background), and the system event when Postgres changes actually start.
      .on('system', {}, (p: RealtimeSystemPayload) => {
        if (p.extension === 'postgres_changes' && p.status === 'ok') refresh().catch(console.error)
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') refresh().catch(console.error)
      })
  }

  /**
   * Queues a Supabase write. Writes run one after another so the server sees them in the
   * order they happened (a trip is created before items reference it, an add before its undo).
   * Takes a function because query builders only fire when awaited. On failure it tells the
   * user and resyncs with the server.
   */
  let writes: Promise<void> = Promise.resolve()
  /** Bumped on every queued write, so refresh() can tell if its snapshot is already outdated. */
  let writeSeq = 0
  /** Bumped when the queue is dropped: what was queued before it is never sent. */
  let queue = 0
  function persist(request: WriteRequest) {
    const mine = queue
    writeSeq++
    pendingWrites.value++
    writes = writes.then(async () => {
      try {
        if (mine === queue) await send(request, () => mine === queue)
      } finally {
        if (mine === queue) pendingWrites.value--
      }
    })
  }

  /** Signed out: what was still waiting belonged to that account. */
  function dropWrites() {
    queue++
    writes = Promise.resolve()
    pendingWrites.value = 0
    unreachable.value = false
  }

  /**
   * One write, once there is connection. One that doesn't reach the server (no connection, a weak
   * signal, the server down for a moment) is tried again until it does: giving up would undo what
   * the person did.
   */
  async function send(request: WriteRequest, wanted: () => boolean) {
    for (let tries = 1; wanted(); tries++) {
      await whenOnline()
      if (!wanted()) return
      let error: unknown
      let status: number | undefined
      try {
        ;({ error, status } = await request())
      } catch (e) {
        error = e // a rejected write must not stall the queue
      }
      if (!wanted()) return
      if (isNetworkError(error) || isTemporary(status)) {
        if (!navigator.onLine) continue
        if (tries === NETWORK_TRIES && !unreachable.value) {
          unreachable.value = true
          toast.show('Sin conexión con el servidor: se guardará en cuanto se pueda.')
        }
        const wait = Math.min(LONGEST_RETRY_MS, RETRY_MS * 2 ** Math.max(0, tries - NETWORK_TRIES))
        await new Promise((resolve) => setTimeout(resolve, wait))
        continue
      }
      unreachable.value = false
      // Saved by an earlier try whose answer never arrived.
      if (!error || (tries > 1 && isAlreadyDone(error))) return
      console.error(error)
      toast.show(isTripClosed(error) ? friendlyError(error) : 'No se pudo guardar el cambio y se ha deshecho.')
      // Not awaited: refresh() waits for this queue to drain, which includes this very write.
      void refresh().catch(console.error)
      return
    }
  }

  // ── Internal helpers ───────────────────────────────────────

  /** The server's row of a product takes the place of the local copy, which has its own id. */
  function putProduct(product: Product) {
    const index = products.value.findIndex((p) => p.id === product.id || p.normalizedName === product.normalizedName)
    if (index === -1) products.value.push(product)
    else products.value[index] = product
  }

  /** Optimistic copy of what the items trigger does on the server. */
  function rememberProductLocally(name: string, quantity: number) {
    const key = normalizeName(name)
    const product = products.value.find((p) => p.normalizedName === key)
    if (product) {
      product.displayName = name
      product.lastQuantity = quantity
      product.timesUsed++
    } else {
      products.value.push({
        id: newId(),
        groupId: groupId.value!,
        normalizedName: key,
        displayName: name,
        lastQuantity: quantity,
        timesUsed: 1,
        aisle: null,
      })
    }
  }

  /** Optimistic copy of what the items trigger does on the server: my default folder follows my adds. */
  function rememberFolderLocally(folderId: string | null) {
    const me = groupStore.members.find((m) => m.id === groupStore.currentMemberId)
    if (me) me.lastShoppingFolderId = folderId
  }

  function findItem(id: string): Item | undefined {
    return items.value.find((i) => i.id === id)
  }

  function removeLocal(id: string) {
    items.value = items.value.filter((i) => i.id !== id)
  }

  /**
   * Deletes a file nothing points to any more. Queued behind the writes that stopped using
   * it; if it fails, all that's left is a stray file, so the user isn't bothered.
   */
  function removePhoto(path: string) {
    writes = writes
      .then(() => deletePhoto(path))
      .then(({ error }) => {
        if (error) console.error(error)
      }, console.error)
  }

  /** Once an edit or delete can no longer be undone, the photo it replaced can go. */
  function dropIfUnused(id: string, path: string | null) {
    if (path && findItem(id)?.photoPath !== path) removePhoto(path)
  }

  /**
   * Runs inside a queued write, which waits and tries again if it doesn't reach the server. If the
   * upload fails for any other reason the item goes back to its previous photo (or none) and the
   * user is told; the rest of the change is still saved.
   */
  async function uploadFor(id: string, path: string, photo: Blob, previous: string | null): Promise<boolean> {
    let error: unknown
    try {
      ;({ error } = await uploadPhoto(path, photo))
    } catch (e) {
      error = e
    }
    // Its path is new every time: if it is there, an earlier try uploaded it.
    if (!error || /already exists/i.test(errorText(error))) return true
    if (isNetworkError(error)) throw error
    console.error(error)
    const item = findItem(id)
    if (item?.photoPath === path) item.photoPath = previous
    toast.show('No se pudo subir la foto.')
    return false
  }

  /** New photo (or none) for an existing item. The old file stays until the change can't be undone. */
  function setPhoto(item: Item, photo: Blob | null) {
    const { id } = item
    const previous = item.photoPath
    const path = photo && newPhotoPath(item.groupId)
    if (photo && path) showPhotoLocally(path, photo)
    item.photoPath = path
    persist(async () => {
      if (photo && path && !(await uploadFor(id, path, photo, previous))) return { error: null }
      return supabase.from('items').update({ photo_path: path }).eq('id', id)
    })
  }

  function updateRemote(id: string, changes: ItemUpdate) {
    persist(() => supabase.from('items').update(changes).eq('id', id))
  }

  /** Undo for edits and merges: puts name, quantity, note and photo back as they were. */
  function restoreFields(snapshot: Item) {
    const item = findItem(snapshot.id)
    if (!item) return
    const discarded = item.photoPath !== snapshot.photoPath ? item.photoPath : null
    Object.assign(item, {
      name: snapshot.name,
      quantity: snapshot.quantity,
      note: snapshot.note,
      photoPath: snapshot.photoPath,
      folderId: snapshot.folderId,
    })
    updateRemote(snapshot.id, {
      name: snapshot.name,
      quantity: snapshot.quantity,
      note: snapshot.note,
      photo_path: snapshot.photoPath,
      folder_id: snapshot.folderId,
    })
    if (discarded) removePhoto(discarded)
  }

  /** Undo for deletes: inserts the row again with the same id. */
  function restoreDeleted(snapshot: Item) {
    upsert(items, snapshot)
    persist(() => supabase.from('items').insert(fromItem(snapshot)))
  }

  /** Deletes the row but keeps its photo, so the delete can still be undone. */
  function deleteRow(id: string) {
    removeLocal(id)
    persist(() => supabase.from('items').delete().eq('id', id))
  }

  /** Undo for adds: the row and its photo go for good. */
  function removeItem(id: string) {
    const path = findItem(id)?.photoPath
    deleteRow(id)
    if (path) removePhoto(path)
  }

  // ── List actions ───────────────────────────────────────────

  function addItem(input: NewItem): Item {
    const name = cleanDisplayName(input.name)
    const photo = input.photo ?? null
    const photoPath = photo && newPhotoPath(groupId.value!)
    if (photo && photoPath) showPhotoLocally(photoPath, photo)
    const item: Item = {
      id: newId(),
      groupId: groupId.value!,
      folderId: input.folderId,
      name,
      quantity: Math.max(1, input.quantity),
      note: input.note?.trim() || null,
      photoPath,
      status: 'pending',
      addedBy: groupStore.currentMemberId,
      addedAt: new Date().toISOString(),
      tripId: null,
      purchasedBy: null,
      purchasedAt: null,
    }
    items.value.push(item)
    rememberProductLocally(name, item.quantity)
    rememberFolderLocally(item.folderId)
    persist(async () => {
      const uploaded = !photo || !photoPath || (await uploadFor(item.id, photoPath, photo, null))
      return supabase.from('items').insert({ ...fromItem(item), photo_path: uploaded ? photoPath : null })
    })
    toast.show(`Añadido: ${name}`, () => removeItem(item.id))
    return item
  }

  /** Adds quantity to an existing pending line instead of creating a duplicate. */
  function mergeInto(id: string, quantity: number, note?: string | null, photo?: Blob | null) {
    const item = findItem(id)
    if (!item) return
    const snapshot = { ...item }
    const add = Math.max(1, quantity)
    const extraNote = note?.trim() || null
    item.quantity = Math.min(999, item.quantity + add)
    if (extraNote && extraNote !== item.note) {
      item.note = (item.note ? `${item.note} · ${extraNote}` : extraNote).slice(0, ITEM_NOTE_MAX)
    }
    rememberProductLocally(item.name, add)
    rememberFolderLocally(item.folderId)
    // Queued before the RPC, whose answer then already carries the new photo.
    if (photo) setPhoto(item, photo)
    // The RPC adds on the server, so a concurrent add from another phone isn't lost.
    persist(async () => {
      const res = await supabase.rpc('merge_item', { item_id: id, add_quantity: add, extra_note: extraNote ?? undefined })
      if (res.data) upsert(items, toItem(res.data))
      return res
    })
    toast.show(
      `${item.name}: ahora ${item.quantity}`,
      () => restoreFields(snapshot),
      () => dropIfUnused(id, snapshot.photoPath),
    )
  }

  /** Adds to the list, merging with a pending line of the same product if there is one. */
  function addOrMerge(input: NewItem) {
    const duplicate = findPendingDuplicate(input.name, input.folderId)
    if (duplicate) mergeInto(duplicate.id, input.quantity, input.note, input.photo)
    else addItem(input)
  }

  function updateItem(
    id: string,
    changes: Pick<Item, 'name' | 'quantity' | 'note' | 'folderId'> & { photo?: PhotoChange },
  ) {
    const item = findItem(id)
    if (!item) return
    const snapshot = { ...item }
    item.name = cleanDisplayName(changes.name) || item.name
    item.quantity = Math.max(1, changes.quantity)
    item.note = changes.note?.trim() || null
    item.folderId = changes.folderId
    const photoChanged = changes.photo !== undefined && (changes.photo !== null || item.photoPath !== null)
    const fieldsChanged =
      item.name !== snapshot.name ||
      item.quantity !== snapshot.quantity ||
      item.note !== snapshot.note ||
      item.folderId !== snapshot.folderId
    if (!fieldsChanged && !photoChanged) return
    if (fieldsChanged) {
      updateRemote(id, { name: item.name, quantity: item.quantity, note: item.note, folder_id: item.folderId })
    }
    if (photoChanged) setPhoto(item, changes.photo ?? null)
    toast.show(
      'Cambios guardados',
      () => restoreFields(snapshot),
      () => dropIfUnused(id, snapshot.photoPath),
    )
  }

  function deleteItem(id: string) {
    const item = findItem(id)
    if (!item) return
    const snapshot = { ...item }
    deleteRow(id)
    toast.show(
      `Borrado: ${item.name}`,
      () => restoreDeleted(snapshot),
      () => dropIfUnused(id, snapshot.photoPath),
    )
  }

  // ── Aisles ─────────────────────────────────────────────────

  /** Where a product goes in Modo compra: where the group put it, or the guess from its name. */
  function aisleOf(name: string): AisleId {
    const key = normalizeName(name)
    const chosen = products.value.find((p) => p.normalizedName === key)?.aisle
    return isAisleId(chosen) ? chosen : guessAisle(name)
  }

  /** Puts a product in an aisle for the whole group; null (or the guessed one) goes back to the guess. */
  function setProductAisle(name: string, aisle: AisleId | null) {
    const key = normalizeName(name)
    if (!key) return
    const chosen = aisle === guessAisle(name) ? null : aisle
    const product = products.value.find((p) => p.normalizedName === key)
    if (product) {
      if (product.aisle === chosen) return
      product.aisle = chosen
    } else {
      if (!chosen) return
      products.value.push({
        id: newId(),
        groupId: groupId.value!,
        normalizedName: key,
        displayName: cleanDisplayName(name),
        lastQuantity: 1,
        timesUsed: 0,
        aisle: chosen,
      })
    }
    toast.show(`${cleanDisplayName(name)} irá en «${aisleName(aisle ?? guessAisle(name))}»`)
    const gid = groupId.value!
    persist(() =>
      supabase.rpc('set_product_aisle', chosen ? { gid, product_name: name, new_aisle: chosen } : { gid, product_name: name }),
    )
  }

  // ── Folder actions ─────────────────────────────────────────

  function findFolderByName(name: string, except?: string): ShoppingFolder | undefined {
    const key = normalizeName(name)
    return folders.value.find((f) => f.id !== except && normalizeName(f.name) === key)
  }

  function insertFolder(folder: ShoppingFolder) {
    persist(() =>
      supabase
        .from('shopping_folders')
        .insert({ id: folder.id, group_id: folder.groupId, name: folder.name, created_by: folder.createdBy }),
    )
  }

  /** A new folder for the group; one with the same name (case and accents don't count) is reused. */
  function createFolder(name: string): ShoppingFolder | null {
    const clean = cleanDisplayName(name).slice(0, 40)
    if (!clean || isGeneral(clean)) return null
    const existing = findFolderByName(clean)
    if (existing) return existing
    const folder: ShoppingFolder = {
      id: newId(),
      groupId: groupId.value!,
      name: clean,
      createdBy: groupStore.currentMemberId,
      createdAt: new Date().toISOString(),
    }
    folders.value.push(folder)
    insertFolder(folder)
    return folder
  }

  /** «General» is where things without a folder go: no folder of the group can be called that. */
  const isGeneral = (name: string) => normalizeName(name) === normalizeName(GENERAL_FOLDER)

  /** False if another folder already has that name. */
  function renameFolder(id: string, name: string): boolean {
    const folder = folders.value.find((f) => f.id === id)
    const clean = cleanDisplayName(name).slice(0, 40)
    if (!folder || !clean) return true
    if (isGeneral(clean) || findFolderByName(clean, id)) return false
    if (clean === folder.name) return true
    folder.name = clean
    persist(() => supabase.from('shopping_folders').update({ name: clean }).eq('id', id))
    return true
  }

  /** Its items (also those in carts and the history) go to «General»; undo puts everything back. */
  function deleteFolder(id: string) {
    const folder = folders.value.find((f) => f.id === id)
    if (!folder) return
    const snapshot = { ...folder }
    const moved = new Set(items.value.filter((i) => i.folderId === id).map((i) => i.id))
    for (const item of items.value) if (moved.has(item.id)) item.folderId = null
    folders.value = folders.value.filter((f) => f.id !== id)
    // The database clears folder_id in its items and in everyone's default.
    persist(() => supabase.from('shopping_folders').delete().eq('id', id))
    toast.show(`Carpeta borrada: ${folder.name}`, () => {
      folders.value.push(snapshot)
      insertFolder(snapshot)
      for (const item of items.value) if (moved.has(item.id)) item.folderId = id
      if (moved.size) persist(() => supabase.from('items').update({ folder_id: id }).in('id', [...moved]))
    })
  }

  // ── Shopping trip actions ──────────────────────────────────

  function startTrip(): Trip {
    if (myActiveTrip.value) return myActiveTrip.value
    const trip: Trip = {
      id: newId(),
      groupId: groupId.value!,
      memberId: groupStore.currentMemberId,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      closedReason: null,
    }
    trips.value.push(trip)
    persist(() =>
      supabase
        .from('trips')
        .insert({ id: trip.id, group_id: trip.groupId, member_id: trip.memberId, started_at: trip.startedAt }),
    )
    return trip
  }

  /**
   * Tap in shopping mode: list → cart, or cart → back to the list. The trip starts with the
   * first item in the cart, so just looking at shopping mode doesn't tell the family I'm shopping.
   */
  function toggleInCart(id: string) {
    const item = findItem(id)
    if (!item) return
    if (item.status === 'in_cart') {
      item.status = 'pending'
      item.tripId = null
    } else {
      item.status = 'in_cart'
      item.tripId = startTrip().id
    }
    updateRemote(id, { status: item.status, trip_id: item.tripId })
  }

  function markNotFound(id: string) {
    const item = findItem(id)
    if (!item) return
    item.status = 'not_found'
    item.tripId = startTrip().id
    updateRemote(id, { status: item.status, trip_id: item.tripId })
  }

  /** Shopping mode: something bought that wasn't on the list (or was) goes straight into my cart. */
  function addToCart(name: string, folderId: string | null) {
    const key = normalizeName(name)
    if (!key) return
    const inCart = myCartItems.value.find((i) => normalizeName(i.name) === key)
    if (inCart) {
      toast.show(`${inCart.name} ya está en el carrito`)
      return
    }
    const onList = findPendingDuplicate(name, folderId)
    if (onList) {
      toggleInCart(onList.id)
      toast.show(`Al carrito: ${onList.name}`, () => toggleInCart(onList.id))
      return
    }
    // The trip first: the queued insert of the item reads it as it is by then, already in the cart.
    startTrip()
    const product = products.value.find((p) => p.normalizedName === key)
    const item = addItem({ name, folderId, quantity: product?.lastQuantity ?? 1 })
    toggleInCart(item.id)
  }

  /** Cart items become purchased; returns how many were bought. */
  function finishTrip(): number {
    const trip = myActiveTrip.value
    if (!trip) return 0
    const now = new Date().toISOString()
    const bought = myCartItems.value
    for (const item of bought) {
      item.status = 'purchased'
      item.purchasedBy = trip.memberId
      item.purchasedAt = now
    }
    trip.finishedAt = now
    trip.closedReason = 'manual'
    persist(() => supabase.rpc('finish_trip', { trip_id: trip.id }))
    return bought.length
  }

  /** Abandons the trip, returning anything in the cart (or not found on it) to the list. */
  function cancelTrip() {
    const trip = myActiveTrip.value
    if (!trip) return
    for (const item of items.value) {
      if (item.tripId !== trip.id || (item.status !== 'in_cart' && item.status !== 'not_found')) continue
      item.status = 'pending'
      item.tripId = null
    }
    trip.finishedAt = new Date().toISOString()
    trip.closedReason = 'cancelled'
    persist(() => supabase.rpc('cancel_trip', { trip_id: trip.id }))
  }

  /**
   * Leaving shopping mode with nothing in the cart: no trip is left open for the family to see.
   * Items marked "no lo encontré" keep the mark for next time, so such a trip is finished, not cancelled.
   */
  function leaveEmptyTrip() {
    const trip = myActiveTrip.value
    if (!trip || myCartItems.value.length) return
    if (items.value.some((i) => i.tripId === trip.id && i.status === 'not_found')) finishTrip()
    else cancelTrip()
  }

  return {
    items,
    products,
    trips,
    folders,
    sortedFolders,
    myLastFolderId,
    folderName,
    pendingItems,
    activeTrips,
    myActiveTrip,
    inCartItems,
    myCartItems,
    history,
    tripById,
    findPendingDuplicate,
    suggest,
    aisleOf,
    setProductAisle,
    pendingWrites,
    unreachable,
    dropWrites,
    load,
    openSaved,
    refresh,
    unload,
    addItem,
    mergeInto,
    addOrMerge,
    updateItem,
    deleteItem,
    createFolder,
    renameFolder,
    deleteFolder,
    startTrip,
    toggleInCart,
    markNotFound,
    addToCart,
    finishTrip,
    cancelTrip,
    leaveEmptyTrip,
  }
})
