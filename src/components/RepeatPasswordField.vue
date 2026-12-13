<script setup lang="ts">
import { computed, ref, useId } from 'vue'

// The «Repite la contraseña» field of every form that sets a new password (sign-up, reset, Cuenta),
// so a typo can't leave you with a password you don't know. The parent blocks saving while
// `repeat !== password`; this only decides when to show the warning.
const props = defineProps<{ password: string; label?: string }>()
const repeat = defineModel<string>({ required: true })

/** Becomes true when leaving the field, so the warning doesn't flash while still typing it. */
const touched = ref(false)
const errorId = useId()

/** Shown once the field is left, or as soon as it's as long as the password and still differs. */
const showMismatch = computed(
  () =>
    repeat.value.length > 0 &&
    repeat.value !== props.password &&
    (touched.value || repeat.value.length >= props.password.length),
)

defineExpose({
  /** For a submit with the field still focused (Enter): show why nothing happens. */
  reveal: () => (touched.value = true),
  reset: () => (touched.value = false),
})
</script>

<template>
  <label class="label">
    {{ label ?? 'Repite la contraseña' }}
    <input
      v-model="repeat"
      class="field"
      type="password"
      autocomplete="new-password"
      :aria-invalid="showMismatch"
      :aria-describedby="showMismatch ? errorId : undefined"
      @blur="touched = true"
    />
    <span v-if="showMismatch" :id="errorId" class="form-error" role="alert">Las contraseñas no coinciden</span>
  </label>
</template>
