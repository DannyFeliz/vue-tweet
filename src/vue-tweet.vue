<template>
  <slot v-if="lastError" name="error" :error="lastError" />
  <slot v-else-if="isLoading" name="loading" />
  <div ref="tweetContainerRef" v-bind="$attrs" />
</template>

<script lang="ts">
// Incremented only when a script load times out so a retry uses a distinct URL
// and isn't coalesced by the browser onto the still-pending request.
let scriptTimeoutRetries = 0
</script>

<script lang="ts" setup>
import {
  ref,
  computed,
  onMounted,
  onUnmounted,
  nextTick,
  watch,
  toRef,
  type PropType,
} from 'vue'

export type TweetLang = 'ar' | 'bn' | 'cs' | 'da' | 'de' | 'el' | 'en' | 'es' | 'fa' | 'fi' | 'fil' | 'fr' | 'he' | 'hi' | 'hu' | 'id' | 'it' | 'ja' | 'ko' | 'msa' | 'nl' | 'no' | 'pl' | 'pt' | 'ro' | 'ru' | 'sv' | 'th' | 'tr' | 'uk' | 'ur' | 'vi' | 'zh-cn' | 'zh-tw'
export type TweetWidgetTheme = 'light' | 'dark'
export type TweetTheme = TweetWidgetTheme | 'system'

export interface TweetProps {
  tweetId?: string
  tweetUrl?: string
  conversation?: 'all' | 'none'
  cards?: 'visible' | 'hidden'
  width?: 'auto' | number
  align?: 'left' | 'right' | 'center'
  theme?: TweetTheme
  lang?: TweetLang
  dnt?: boolean
}

const props = defineProps({
  tweetId: {
    type: String,
    default: '',
  },
  tweetUrl: {
    type: String,
    default: '',
  },
  conversation: {
    type: String as PropType<'all' | 'none'>,
    default: 'all',
    validator: (value: string) => ['all', 'none'].includes(value),
  },
  cards: {
    type: String as PropType<'visible' | 'hidden'>,
    default: 'visible',
    validator: (value: string) => ['visible', 'hidden'].includes(value),
  },
  width: {
    type: [String, Number] as PropType<'auto' | number>,
    default: 'auto',
    validator: (value: string | number) => {
      if (typeof value === 'string') {
        return value === 'auto'
      }
      if (typeof value === 'number') {
        return value >= 250 && value <= 550
      }
      return false
    },
  },
  align: {
    type: String as PropType<'left' | 'right' | 'center'>,
    default: undefined,
    validator: (value: string | undefined) =>
      ['left', 'right', 'center', undefined].includes(value),
  },
  theme: {
    type: String as PropType<TweetTheme>,
    default: 'light',
    validator: (value: string) => ['light', 'dark', 'system'].includes(value),
  },
  lang: {
    type: String as PropType<TweetLang>,
    default: 'en',
  },
  dnt: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits<{
  'tweet-load-success': [twitterWidgetElement: HTMLDivElement]
  'tweet-load-error': [error: Error]
}>()

defineSlots<{
  loading?: () => unknown
  error?: (props: { error: Error }) => unknown
}>()

const TWITTER_SCRIPT_URL = 'https://platform.twitter.com/widgets.js'
const SCRIPT_LOAD_TIMEOUT_MS = 30000
const SCRIPT_POLL_INTERVAL_MS = 100
const TOMBSTONE_DETECT_DELAY_MS = 1000
const TWEET_URL_REGEX = /^(?:https?:\/\/)?(?:www\.)?(?:twitter|x)\.com\/.+?\/status(?:es)?\/(\d+)(?:[/?#]|$)/i

const isLoading = ref(true)
const lastError = ref<Error | null>(null)
const tweetContainerRef = ref<HTMLDivElement>()
const activeTimers = new Set<ReturnType<typeof setInterval>>()
let cleanupActiveRender: (() => void) | null = null
let renderGeneration = 0

// Created in onMounted so importing/rendering the component doesn't touch `window` (SSR-safe)
let darkModeMediaQuery: MediaQueryList | undefined
const lastSystemTheme = ref<TweetWidgetTheme>('light')

function getSystemTheme(): TweetWidgetTheme {
  return darkModeMediaQuery?.matches ? 'dark' : 'light'
}

const resolvedTheme = computed<TweetWidgetTheme>(() =>
  props.theme === 'system' ? lastSystemTheme.value : props.theme
)

function onSystemThemeChange(): void {
  const newTheme = getSystemTheme()
  if (newTheme !== lastSystemTheme.value) {
    lastSystemTheme.value = newTheme
    // Re-render the tweet with the updated OS theme
    renderTweet()
  }
}

function startListeningToSystemTheme(): void {
  darkModeMediaQuery?.addEventListener('change', onSystemThemeChange)
}

function stopListeningToSystemTheme(): void {
  darkModeMediaQuery?.removeEventListener('change', onSystemThemeChange)
}

onMounted(() => {
  darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  lastSystemTheme.value = getSystemTheme()
  if (props.theme === 'system') {
    startListeningToSystemTheme()
  }
  renderTweet()
})

onUnmounted(() => {
  renderGeneration++
  cleanupActiveRender?.()
  stopListeningToSystemTheme()
  activeTimers.forEach(clearInterval)
  activeTimers.clear()
})

// Re-render when any prop changes
watch(toRef(props), renderTweet, {
  deep: true,
})

// Manage the matchMedia listener when theme prop toggles to/from 'system'
watch(() => props.theme, (newTheme, oldTheme) => {
  if (newTheme === 'system' && oldTheme !== 'system') {
    startListeningToSystemTheme()
  } else if (newTheme !== 'system' && oldTheme === 'system') {
    stopListeningToSystemTheme()
  }
})

function setError(error: Error): void {
  if (tweetContainerRef.value) {
    tweetContainerRef.value.innerHTML = ''
  }
  lastError.value = error
  isLoading.value = false
  emit('tweet-load-error', error)
}

defineExpose({
  /** Re-run tweet rendering, e.g. from a "Retry" button in the error slot */
  reload: () => renderTweet(),
})

function renderTweet(): void {
  const generation = ++renderGeneration
  cleanupActiveRender?.()
  const params = getTweetParams()
  if (!params) {
    return
  }

  isLoading.value = true
  lastError.value = null

  loadTwitterScript()
    .then(() => {
      if (generation !== renderGeneration) {
        return
      }
      return renderTweetContent(params, generation)
    })
    .catch((error: unknown) => {
      if (generation !== renderGeneration) {
        return
      }
      const normalizedError = error instanceof Error ? error : new Error(String(error))
      console.error('Error loading Twitter widget:', normalizedError)
      setError(normalizedError)
    })
}

type TwitterWidgets = Awaited<ReturnType<NonNullable<Window['twttr']>['ready']>>['widgets']

function createTweetWithTombstoneCheck(
  widgets: TwitterWidgets,
  tweetId: string,
  container: HTMLDivElement,
  options: Record<string, unknown>
): Promise<{ element?: HTMLDivElement; unavailable?: boolean }> {
  return new Promise((resolve, reject) => {
    let settled = false
    let sawResults = false
    let sawRendered = false
    let tombstoneTimer: ReturnType<typeof setTimeout> | undefined

    const cleanup = () => {
      window.removeEventListener('message', onMessage)
      if (tombstoneTimer !== undefined) {
        clearTimeout(tombstoneTimer)
        tombstoneTimer = undefined
      }
      if (cleanupActiveRender === cleanup) {
        cleanupActiveRender = null
      }
    }

    const finish = (outcome: { element?: HTMLDivElement; unavailable?: boolean }) => {
      if (settled) {
        outcome.element?.remove()
        return
      }
      settled = true
      cleanup()
      resolve(outcome)
    }

    // ponytail: relies on Twitter's undocumented `twttr.private.*` postMessage
    // sequence (`results` -> `resize` without `rendered`). Twitter's embed renders
    // deleted/suspended tweets ("TweetTombstone") via `handleSkeletonLayout`,
    // which never posts `rendered` and leaves `widgets.createTweet()` pending
    // forever. Healthy tweets post `resize` and `rendered` in the same handler;
    // if Twitter changes these message names, add a general render timeout fallback.
    const onMessage = (event: MessageEvent) => {
      if (settled) {
        return
      }
      const iframe = container.querySelector('iframe')
      if (!iframe?.contentWindow || event.source !== iframe.contentWindow) {
        return
      }
      const method =
        typeof event.data === 'object' && event.data !== null
          ? (event.data as { 'twttr.embed'?: { method?: unknown } })['twttr.embed']?.method
          : undefined
      if (method === 'twttr.private.results') {
        sawResults = true
      } else if (method === 'twttr.private.rendered') {
        sawRendered = true
        if (tombstoneTimer !== undefined) {
          clearTimeout(tombstoneTimer)
          tombstoneTimer = undefined
        }
      } else if (
        method === 'twttr.private.resize' &&
        sawResults &&
        !sawRendered &&
        tombstoneTimer === undefined
      ) {
        tombstoneTimer = setTimeout(() => {
          finish({ unavailable: true })
        }, TOMBSTONE_DETECT_DELAY_MS)
      }
    }

    cleanupActiveRender = cleanup
    window.addEventListener('message', onMessage)

    let widgetPromise: Promise<HTMLDivElement | undefined>
    try {
      widgetPromise = widgets.createTweet(tweetId, container, options)
    } catch (error) {
      settled = true
      cleanup()
      reject(error)
      return
    }

    widgetPromise.then(
      (element) => finish({ element }),
      (error) => {
        if (settled) {
          return
        }
        settled = true
        cleanup()
        reject(error)
      }
    )
  })
}

function renderTweetContent(
  params: { tweetId: string; tweetOptions: Record<string, unknown> },
  generation: number
): Promise<void> {
  if (!window.twttr) {
    return Promise.reject(new Error('Failed to load the Twitter widgets script.'))
  }

  return window.twttr.ready().then(({ widgets }) => {
    const container = tweetContainerRef.value
    if (!container || generation !== renderGeneration) {
      // The component was unmounted or a newer render started while the script was loading
      return
    }

    // Clear previously rendered tweet before rendering the updated tweet
    container.innerHTML = ''

    return createTweetWithTombstoneCheck(widgets, params.tweetId, container, params.tweetOptions)
      .then(async ({ element: twitterWidgetElement, unavailable }) => {
        // Since we're mutating the DOM directly with the embed we need to tell Vue wait until the DOM update
        await nextTick()

        if (generation !== renderGeneration) {
          twitterWidgetElement?.remove()
          return
        }

        if (twitterWidgetElement) {
          emit('tweet-load-success', twitterWidgetElement)
        } else {
          setError(
            new Error(
              unavailable
                ? 'Tweet is unavailable or has been deleted.'
                : 'Failed to load tweet.'
            )
          )
        }
      })
  }).finally(() => {
    if (generation === renderGeneration) {
      isLoading.value = false
    }
  })
}

function getTweetParams(): { tweetId: string; tweetOptions: Record<string, unknown> } | null {
  const { tweetId: rawTweetId, tweetUrl, ...tweetOptions } = props
  let tweetId = rawTweetId

  let error: Error | null = null
  if (tweetId && tweetUrl) {
    error = new Error('Cannot provide both tweet-id and tweet-url.')
  } else if (tweetId) {
    if (!/^\d+$/.test(tweetId)) {
      error = new Error(
        'Invalid tweet-id, please provide a valid numerical tweet-id.'
      )
    }
  } else if (tweetUrl) {
    const match = tweetUrl.trim().match(TWEET_URL_REGEX)
    if (match) {
      tweetId = match[1]
    } else {
      error = new Error('Invalid tweet-url.')
    }
  } else {
    error = new Error('Must provide either tweet-id or tweet-url.')
  }

  if (error) {
    setError(error)
    return null
  }

  return {
    tweetId,
    tweetOptions: {
      ...tweetOptions,
      // Always pass the resolved theme ('dark' | 'light') to the Twitter widget, never 'system'
      theme: resolvedTheme.value,
    },
  }
}

function loadTwitterScript(): Promise<void> {
  if (window.twttr || window.___$twitterScriptLoaded___) {
    return Promise.resolve()
  }

  if (!window.___$twitterScriptLoading___) {
    window.___$twitterScriptLoading___ = true
    let retired = false

    const script = document.createElement('script')
    script.src = scriptTimeoutRetries > 0
      ? `${TWITTER_SCRIPT_URL}?retry=${scriptTimeoutRetries}`
      : TWITTER_SCRIPT_URL
    script.async = true
    const loadTimeout = setTimeout(() => {
      retired = true
      scriptTimeoutRetries++
      window.___$twitterScriptLoading___ = false
      script.remove()
    }, SCRIPT_LOAD_TIMEOUT_MS)
    script.addEventListener('load', () => {
      clearTimeout(loadTimeout)
      window.___$twitterScriptLoaded___ = true
      if (!retired) {
        window.___$twitterScriptLoading___ = false
      }
    }, false)
    script.addEventListener('error', () => {
      clearTimeout(loadTimeout)
      script.remove()
      if (!retired) {
        // Reset so a later render can retry; the poll below reports the failure
        window.___$twitterScriptLoading___ = false
      }
    }, false)
    document.body.appendChild(script)
  }

  // Poll until the script — possibly requested by another component instance — is ready
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const waitInterval = setInterval(() => {
      if (window.twttr || window.___$twitterScriptLoaded___) {
        clearInterval(waitInterval)
        activeTimers.delete(waitInterval)
        resolve()
      } else if (!window.___$twitterScriptLoading___ || Date.now() - startedAt >= SCRIPT_LOAD_TIMEOUT_MS) {
        clearInterval(waitInterval)
        activeTimers.delete(waitInterval)
        reject(new Error('Failed to load the Twitter widgets script.'))
      }
    }, SCRIPT_POLL_INTERVAL_MS)
    activeTimers.add(waitInterval)
  })
}
</script>
