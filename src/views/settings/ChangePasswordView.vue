<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/settings/profile" :text="''" />
        </ion-buttons>
        <ion-title>{{ t('settings.changePassword') }}</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content :fullscreen="true">
      <form class="wrap" @submit.prevent="onSubmit">
        <p class="intro">{{ t('settings.passwordIntro') }}</p>

        <div class="input-wrap">
          <input
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            class="input"
            :placeholder="t('auth.newPassword')"
            required
          />
          <button
            type="button"
            class="eye-btn"
            :aria-label="t(showPassword ? 'settings.hidePassword' : 'settings.showPassword')"
            @click="showPassword = !showPassword"
          >
            <ion-icon :icon="showPassword ? eyeOff : eye" />
          </button>
        </div>

        <div class="input-wrap">
          <input
            v-model="confirm"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            class="input"
            :placeholder="t('auth.confirmPassword')"
            required
          />
        </div>

        <!-- Indice en direct, non bloquant tant qu'on tape. -->
        <p v-if="hint" class="msg" :class="hint.ok ? 'msg-ok' : 'msg-hint'">{{ hint.text }}</p>
        <p v-if="errorMsg" class="msg msg-error">{{ errorMsg }}</p>

        <button type="submit" class="save-btn" :disabled="loading || !canSubmit">
          {{ loading ? t('common.loading') : t('common.save') }}
        </button>
      </form>
    </ion-content>
  </ion-page>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent, IonIcon,
  IonButtons, IonBackButton, toastController
} from '@ionic/vue'
import { eye, eyeOff } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { isOnline } from '@/lib/network'

const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()

const password = ref('')
const confirm = ref('')
const showPassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

const canSubmit = computed(() =>
  password.value.length >= 8 && password.value === confirm.value
)

const hint = computed(() => {
  if (!password.value || !confirm.value) return null
  if (password.value.length < 8) return { ok: false, text: t('auth.errors.passwordTooShort') }
  if (password.value !== confirm.value) return { ok: false, text: t('auth.errors.passwordMismatch') }
  return { ok: true, text: t('auth.passwordsMatch') }
})

watch([password, confirm], () => { errorMsg.value = '' })

async function onSubmit() {
  if (!canSubmit.value || loading.value) return
  errorMsg.value = ''
  if (!(await isOnline())) {
    errorMsg.value = t('settings.passwordOffline')
    return
  }
  loading.value = true
  try {
    await auth.updatePassword(password.value)
    const toast = await toastController.create({
      message: t('settings.passwordChanged'),
      duration: 2500,
      position: 'top'
    })
    await toast.present()
    router.back()
  } catch (e) {
    const msg = (e.message || '').toLowerCase()
    if (msg.includes('different from the old') || msg.includes('should be different')) {
      errorMsg.value = t('auth.errors.passwordSameAsOld')
    } else if (msg.includes('reauthentication')) {
      // Option « changement sécurisé » de Supabase : session trop ancienne.
      errorMsg.value = t('settings.passwordReauth')
    } else {
      errorMsg.value = t('settings.passwordError')
    }
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
ion-toolbar { --background: var(--navy2); }
ion-title { font-family: var(--font-app); font-weight: 600; }

.wrap {
  display: flex;
  flex-direction: column;
  padding: var(--space-5) var(--space-4);
  max-width: 460px;
  margin: 0 auto;
}
.intro {
  font-family: var(--font-app);
  font-size: 14px;
  line-height: 1.5;
  color: var(--muted);
  margin: 0 0 var(--space-5);
}

.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
  margin-bottom: var(--space-4);
}
.input {
  flex: 1;
  background: transparent;
  border: 1px solid var(--gold-border-md);
  color: var(--cream);
  padding: 15px 48px 15px 16px;
  border-radius: var(--radius-md);
  font-family: var(--font-app);
  font-size: 15px;
}
.input::placeholder { color: var(--muted); }
.input:focus {
  outline: none;
  border-color: var(--gold);
}
.eye-btn {
  position: absolute;
  right: 4px;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  color: var(--muted);
  font-size: 20px;
  cursor: pointer;
}

.msg { font-family: var(--font-app); font-size: 13px; margin: 0 0 var(--space-4); }
.msg-error { color: var(--color-error); }
.msg-hint { color: var(--muted); }
.msg-ok { color: var(--color-success); }

.save-btn {
  min-height: 48px;
  margin-top: var(--space-2);
  border: none;
  border-radius: var(--radius-full);
  background: var(--gold);
  color: var(--on-gold);
  font-family: var(--font-app);
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.save-btn:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
