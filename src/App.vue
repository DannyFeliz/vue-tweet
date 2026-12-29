<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import VueTweet, { type TweetLang, type TweetProps } from './vue-tweet.vue'

interface TestConfig {
  name: string
  props: Partial<TweetProps>
  hasCustomSlots?: boolean
  hasCallbacks?: boolean
}

interface VariationMeta {
  label: string
  value: string
}

interface VariationConfig {
  title: string
  isProp?: boolean
  description: string
  meta?: VariationMeta[]
  values?: { label: string; items: string[] }
  tests: TestConfig[]
}

const supportedLanguages: TweetLang[] = [
  'ar', 'bn', 'cs', 'da', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fil', 'fr',
  'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'msa', 'nl', 'no', 'pl', 'pt',
  'ro', 'ru', 'sv', 'th', 'tr', 'uk', 'ur', 'vi', 'zh-cn', 'zh-tw',
]

const currentHash = ref(window.location.hash.slice(1) || 'themes')

const tweetStatuses = ref<Record<string, 'success' | 'error'>>({})
const tweetErrors = ref<Record<string, Error>>({})

type VueTweetInstance = InstanceType<typeof VueTweet>
const tweetRefs: Record<string, VueTweetInstance | null> = {}

function setTweetRef(name: string, el: unknown) {
  tweetRefs[name] = el as VueTweetInstance | null
}

function onTweetLoadSuccess(testName: string, embedNode: HTMLDivElement) {
  tweetStatuses.value[testName] = 'success'
  console.log('onTweetLoadSuccess callback', testName, embedNode)
}

function onTweetLoadError(testName: string, error: Error) {
  tweetStatuses.value[testName] = 'error'
  tweetErrors.value[testName] = error
  console.log('onTweetLoadError callback', testName, error)
}

const copiedCard = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

interface HighlightToken {
  type?: string
  text: string
}

function getSnippet(test: TestConfig): string {
  const attrs: string[] = []
  const { tweetId, tweetUrl: propUrl, theme, align, width, cards, conversation, lang, dnt } = test.props
  const effectiveTweetUrl = propUrl ?? (tweetId ? undefined : tweetUrl)

  if (test.hasCustomSlots) {
    attrs.push('ref="tweetRef"')
  }
  if (tweetId) {
    attrs.push(`tweet-id="${tweetId}"`)
  }
  if (effectiveTweetUrl) {
    attrs.push(`tweet-url="${effectiveTweetUrl}"`)
  }
  if (theme) {
    attrs.push(`theme="${theme}"`)
  }
  if (align) {
    attrs.push(`align="${align}"`)
  }
  if (width !== undefined) {
    attrs.push(typeof width === 'number' ? `:width="${width}"` : `width="${width}"`)
  }
  if (cards) {
    attrs.push(`cards="${cards}"`)
  }
  if (conversation) {
    attrs.push(`conversation="${conversation}"`)
  }
  if (lang) {
    attrs.push(`lang="${lang}"`)
  }
  if (dnt !== undefined) {
    attrs.push(`:dnt="${dnt}"`)
  }
  if (test.hasCallbacks) {
    attrs.push('@tweet-load-success="onTweetLoaded"')
    attrs.push('@tweet-load-error="onTweetError"')
  }

  const formattedAttrs = attrs.map((attr) => `  ${attr}`).join('\n')

  let templateCode: string
  if (test.hasCustomSlots) {
    templateCode = `<VueTweet\n${formattedAttrs}\n>
  <template #loading>
    <span>Loading tweet...</span>
  </template>
  <template #error="{ error }">
    <p>{{ error.message }}</p>
    <button @click="tweetRef?.reload()">Retry</button>
  </template>
</VueTweet>`
  } else if (attrs.length === 1 && attrs[0].length <= 35) {
    templateCode = `<VueTweet ${attrs[0]} />`
  } else {
    templateCode = `<VueTweet\n${formattedAttrs}\n/>`
  }

  if (!test.hasCustomSlots && !test.hasCallbacks) {
    return templateCode
  }

  const imports: string[] = []
  const body: string[] = []

  if (test.hasCustomSlots) {
    imports.push("import { ref } from 'vue'")
    body.push('const tweetRef = ref<InstanceType<typeof VueTweet> | null>(null)')
  }
  imports.push("import VueTweet from 'vue-tweet'")

  if (test.hasCallbacks) {
    body.push(`function onTweetLoaded(el: HTMLDivElement) {
  console.log('Loaded:', el)
}

function onTweetError(error: Error) {
  console.error('Error:', error)
}`)
  }

  const indentedTemplate = templateCode
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')

  const closeScript = '</' + 'script>'

  return `<script setup lang="ts">
${imports.join('\n')}

${body.join('\n\n')}
${closeScript}

<template>
${indentedTemplate}
</template>`
}

function tokenizeScript(code: string): HighlightToken[] {
  const tokens: HighlightToken[] = []
  const scriptRegex = /('[^']*')|\b(import|from|const|function|null|typeof)\b|\b(InstanceType|VueTweet|HTMLDivElement|Error)\b|\b(ref|console|log|error)\b|([<>{}()|:=,.])/g
  let lastIndex = 0

  for (const match of code.matchAll(scriptRegex)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      tokens.push({ text: code.slice(lastIndex, start) })
    }

    if (match[1]) {
      tokens.push({ type: 'hl-string', text: match[1] })
    } else if (match[2]) {
      tokens.push({ type: 'hl-directive', text: match[2] })
    } else if (match[3]) {
      tokens.push({ type: 'hl-component', text: match[3] })
    } else if (match[4]) {
      tokens.push({ type: 'hl-tag', text: match[4] })
    } else if (match[5]) {
      tokens.push({ type: 'hl-punct', text: match[5] })
    }

    lastIndex = start + match[0].length
  }

  if (lastIndex < code.length) {
    tokens.push({ text: code.slice(lastIndex) })
  }

  return tokens
}

function tokenizeVueSfc(code: string): HighlightToken[] {
  const tokens: HighlightToken[] = []
  const scriptBlockRegex = /(<script[^>]*>)([\s\S]*?)(<\/script>)/g
  let lastIndex = 0

  for (const match of code.matchAll(scriptBlockRegex)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      tokens.push(...tokenizeVueTemplate(code.slice(lastIndex, start)))
    }

    const [, openTag, scriptBody, closeTag] = match
    tokens.push(...tokenizeVueTemplate(openTag))
    tokens.push(...tokenizeScript(scriptBody))
    tokens.push(...tokenizeVueTemplate(closeTag))

    lastIndex = start + match[0].length
  }

  if (lastIndex < code.length) {
    tokens.push(...tokenizeVueTemplate(code.slice(lastIndex)))
  }

  return tokens
}

function tokenizeVueTemplate(code: string): HighlightToken[] {
  const tokens: HighlightToken[] = []
  const outerRegex = /(<\/?)([A-Za-z][\w-]*)([^>]*?)(\/?>)|(\{\{)([\s\S]*?)(\}\})/g
  const attrRegex = /([:@#]?[\w-]+)(?:(=)("[^"]*"))?/g
  let lastIndex = 0

  for (const match of code.matchAll(outerRegex)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      tokens.push({ text: code.slice(lastIndex, start) })
    }

    if (match[1]) {
      const [, open, tagName, rawAttrs, close] = match
      tokens.push({ type: 'hl-punct', text: open })
      tokens.push({
        type: /^[A-Z]/.test(tagName) ? 'hl-component' : 'hl-tag',
        text: tagName,
      })

      let attrLastIndex = 0
      for (const attrMatch of rawAttrs.matchAll(attrRegex)) {
        const attrStart = attrMatch.index ?? 0
        if (attrStart > attrLastIndex) {
          tokens.push({ text: rawAttrs.slice(attrLastIndex, attrStart) })
        }

        const [, name, eq, value] = attrMatch
        tokens.push({
          type: /^[:@#]/.test(name) ? 'hl-directive' : 'hl-attr',
          text: name,
        })
        if (eq && value !== undefined) {
          tokens.push({ type: 'hl-punct', text: eq })
          tokens.push({ type: 'hl-string', text: value })
        }
        attrLastIndex = attrStart + attrMatch[0].length
      }
      if (attrLastIndex < rawAttrs.length) {
        tokens.push({ text: rawAttrs.slice(attrLastIndex) })
      }

      tokens.push({ type: 'hl-punct', text: close })
    } else if (match[5]) {
      const [, , , , , openBrace, expr, closeBrace] = match
      tokens.push({ type: 'hl-punct', text: openBrace })
      tokens.push({ type: 'hl-expr', text: expr })
      tokens.push({ type: 'hl-punct', text: closeBrace })
    }

    lastIndex = start + match[0].length
  }

  if (lastIndex < code.length) {
    tokens.push({ text: code.slice(lastIndex) })
  }

  return tokens
}

async function copySnippet(test: TestConfig) {
  await navigator.clipboard.writeText(getSnippet(test))
  copiedCard.value = test.name
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copiedCard.value = null
  }, 1500)
}

function updateHash() {
  currentHash.value = window.location.hash.slice(1) || 'themes'
}

onMounted(() => {
  window.addEventListener('hashchange', updateHash)
})

onUnmounted(() => {
  window.removeEventListener('hashchange', updateHash)
  clearTimeout(copiedTimer)
})

const tweetUrl = 'https://x.com/vuejs/status/1753678159067881809'

const variations = computed((): Record<string, VariationConfig> => {
  return {
    themes: {
      title: 'theme',
      isProp: true,
      meta: [
        { label: 'Type', value: "'light' | 'dark' | 'system'" },
        { label: 'Default', value: "'light'" },
      ],
      description: "Sets the color scheme of the embedded tweet. 'light' and 'dark' are fixed, while 'system' follows your visitor's OS preference via prefers-color-scheme and re-renders if they switch modes.",
      tests: [
        { name: 'Light Theme', props: { theme: 'light' } },
        { name: 'Dark Theme', props: { theme: 'dark' } },
        { name: 'System Theme', props: { theme: 'system' } },
      ]
    },
    alignment: {
      title: 'align',
      isProp: true,
      meta: [
        { label: 'Type', value: "'left' | 'right' | 'center' | undefined" },
        { label: 'Default', value: 'undefined' },
      ],
      description: "Positions the tweet inside its container. 'left' and 'right' float the embed so surrounding text can wrap around it, and 'center' centers it horizontally. These examples use a 300px width so you can actually see the alignment.",
      tests: [
        { name: 'Left Aligned', props: { align: 'left', width: 300 } },
        { name: 'Center Aligned', props: { align: 'center', width: 300 } },
        { name: 'Right Aligned', props: { align: 'right', width: 300 } },
        { name: 'No Alignment (undefined)', props: { width: 300 } },
      ]
    },
    width: {
      title: 'width',
      isProp: true,
      meta: [
        { label: 'Type', value: "'auto' | number" },
        { label: 'Default', value: "'auto'" },
      ],
      description: "Sets the maximum width of the tweet in pixels. Pass 'auto' to let Twitter pick a responsive width, or a whole number between 250 and 550.",
      tests: [
        { name: 'Auto Width', props: { width: 'auto' } },
        { name: 'Minimum Width (250px)', props: { width: 250 } },
        { name: 'Medium Width (400px)', props: { width: 400 } },
        { name: 'Maximum Width (550px)', props: { width: 550 } },
      ]
    },
    cards: {
      title: 'cards',
      isProp: true,
      meta: [
        { label: 'Type', value: "'visible' | 'hidden'" },
        { label: 'Default', value: "'visible'" },
      ],
      description: "Controls whether links in a tweet expand into photo, video, or link preview cards. Set it to 'hidden' when you only want the tweet text without the extra media box below it.",
      tests: [
        { name: 'Cards Visible', props: { cards: 'visible', tweetUrl: "https://x.com/TheBabylonBee/status/1945287318044025338" } },
        { name: 'Cards Hidden', props: { cards: 'hidden', tweetUrl: "https://x.com/TheBabylonBee/status/1945287318044025338" } },
      ]
    },
    conversation: {
      title: 'conversation',
      isProp: true,
      meta: [
        { label: 'Type', value: "'all' | 'none'" },
        { label: 'Default', value: "'all'" },
      ],
      description: "Decides whether parent tweets in a reply thread show up above the embedded tweet. Use 'none' to render only the linked tweet on its own.",
      tests: [
        { name: 'Show All Conversations', props: { conversation: 'all' } },
        { name: 'Hide Conversations', props: { conversation: 'none' } },
      ]
    },
    languages: {
      title: 'lang',
      isProp: true,
      meta: [
        { label: 'Type', value: 'TweetLang' },
        { label: 'Default', value: "'en'" },
      ],
      description: "Changes the language of Twitter's UI chrome (dates, buttons, and labels) using a supported language code like 'en', 'es', or 'ja'. It does not translate the tweet's own text.",
      values: {
        label: 'Supported languages',
        items: supportedLanguages,
      },
      tests: [
        { name: 'English', props: { lang: 'en' } },
        { name: 'Spanish', props: { lang: 'es' } },
      ]
    },
    dnt: {
      title: 'dnt',
      isProp: true,
      meta: [
        { label: 'Type', value: 'boolean' },
        { label: 'Default', value: 'false' },
      ],
      description: "Turns on Twitter's Do Not Track mode so embedded tweets aren't used for personalized suggestions or ads. Note that widgets.js applies this page-wide once any embed enables it.",
      tests: [
        // Only one card: widgets.js applies DNT page-globally, so a dnt=false
        // embed next to this one would report dnt=true anyway
        { name: 'DNT Enabled', props: { dnt: true } },
      ]
    },
    tweetId: {
      title: 'tweet-id',
      isProp: true,
      meta: [
        { label: 'Type', value: 'string' },
        { label: 'Default', value: "''" },
      ],
      description: "Pass the numeric ID of a tweet directly instead of a full URL. You must provide either tweet-id or tweet-url, never both at the same time.",
      tests: [
        { name: 'Vue.js Tweet by ID', props: { tweetId: '1753678159067881809' } },
        { name: 'BabylonBee Tweet by ID', props: { tweetId: '1945287318044025338' } },
        { name: 'Tweet ID with Theme', props: { tweetId: '1753678159067881809', theme: 'dark' } },
        { name: 'Tweet ID with Alignment', props: { tweetId: '1945287318044025338', align: 'center' } },
      ]
    },
    slots: {
      title: 'Slots',
      meta: [
        { label: 'Slots', value: '#loading, #error="{ error }"' },
        { label: 'Exposed', value: 'reload()' },
      ],
      description: "Customize what renders while a tweet is loading or if it fails. The error slot receives the Error object, and you can call reload() on the component ref to wire up a retry button.",
      tests: [
        { name: 'Custom Loading Slot', props: {}, hasCustomSlots: true },
        { name: 'Custom Error Slot (use invalid URL)', props: { tweetUrl: 'https://invalid-url' }, hasCustomSlots: true },
      ]
    },
    callbacks: {
      title: 'Events',
      meta: [
        { label: 'Success', value: '@tweet-load-success (el: HTMLDivElement)' },
        { label: 'Error', value: '@tweet-load-error (error: Error)' },
      ],
      description: "Listen for when the widget finishes rendering or fails to load. Both events are typed, giving you the rendered HTMLDivElement on success or an Error instance on failure.",
      tests: [
        { name: 'Success Callback', props: {}, hasCallbacks: true },
        { name: 'Error Callback (invalid URL)', props: { tweetUrl: 'https://invalid-url' }, hasCallbacks: true, hasCustomSlots: true },
      ]
    },
    errors: {
      title: 'Error handling',
      meta: [
        { label: 'Props', value: 'tweet-id / tweet-url' },
      ],
      description: "Bad IDs, malformed URLs, or passing both tweet-id and tweet-url fail right away before Twitter's script is even requested. Deleted or unavailable (tombstone) tweets also transition cleanly to the error state instead of hanging in loading. Share links from X with query strings like ?s=20 are parsed and accepted as-is.",
      tests: [
        { name: 'Invalid URL', props: { tweetUrl: 'https://invalid-url' }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'Both ID and URL', props: { tweetId: '1753678159067881809', tweetUrl }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'Non-numeric ID', props: { tweetId: 'not-a-number' }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'Deleted / Unavailable Tweet', props: { tweetId: '1756796936374378660' }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'URL with Query String', props: { tweetUrl: `${tweetUrl}?s=20&t=abc123` }, hasCustomSlots: true, hasCallbacks: true },
      ]
    },
    combined: {
      title: 'Combined props',
      description: "Every prop works together. Here are a few realistic combinations of theme, alignment, width, cards, conversation, and language in one component.",
      tests: [
        { 
          name: 'Dark Theme + Right Aligned + 400px', 
          props: { theme: 'dark', align: 'right', width: 400 } 
        },
        { 
          name: 'Light Theme + Center + Hidden Cards', 
          props: { theme: 'light', align: 'center', cards: 'hidden' } 
        },
        { 
          name: 'Dark + No Conversation + Spanish', 
          props: { theme: 'dark', conversation: 'none', lang: 'es' } 
        },
        { 
          name: 'Tweet ID + All Options Combined', 
          props: { 
            tweetId: '1753678159067881809',
            theme: 'dark', 
            align: 'center', 
            width: 450, 
            cards: 'visible', 
            conversation: 'all', 
            lang: 'en'
          } 
        },
      ]
    }
  }
})

const currentVariation = computed(() => {
  return variations.value[currentHash.value]
})

const navigationItems = computed(() => {
  return Object.keys(variations.value)
})
</script>

<template>
  <div class="playground">
    <header class="header">
      <h1>Vue Tweet Component Playground</h1>
      <p>Select a variation to test different props and features</p>
    </header>

    <nav class="navigation">
      <a 
        v-for="item in navigationItems" 
        :key="item"
        :href="`#${item}`"
        :class="{ active: currentHash === item }"
      >
        {{ item.charAt(0).toUpperCase() + item.slice(1) }}
      </a>
    </nav>

    <main class="content" v-if="currentVariation">
      <div class="variation-header">
        <div class="variation-title-row">
          <h2 :class="{ 'prop-title': currentVariation.isProp }">{{ currentVariation.title }}</h2>
          <div v-if="currentVariation.meta?.length" class="variation-meta">
            <span v-for="item in currentVariation.meta" :key="item.label" class="meta-badge">
              <strong>{{ item.label }}:</strong> <code>{{ item.value }}</code>
            </span>
          </div>
        </div>
        <p class="variation-description">{{ currentVariation.description }}</p>
        <div v-if="currentVariation.values" class="variation-values">
          <span class="variation-values-label">{{ currentVariation.values.label }} ({{ currentVariation.values.items.length }}):</span>
          <div class="value-chip-list">
            <code v-for="item in currentVariation.values.items" :key="item" class="value-chip">{{ item }}</code>
          </div>
        </div>
      </div>

      <div class="tests-grid">
        <div 
          v-for="test in currentVariation.tests" 
          :key="test.name"
          class="test-item"
        >
          <h3>{{ test.name }}</h3>
          <div class="code-block">
            <div class="code-header">
              <span>Vue</span>
              <button
                type="button"
                class="copy-button"
                @click="copySnippet(test)"
              >
                {{ copiedCard === test.name ? 'Copied!' : 'Copy' }}
              </button>
            </div>
            <pre class="code-snippet"><code><span v-for="(token, idx) in tokenizeVueSfc(getSnippet(test))" :key="idx" :class="token.type">{{ token.text }}</span></code></pre>
          </div>
          
          <div class="tweet-container">
            <vue-tweet
              :ref="(el) => setTweetRef(test.name, el)"
              :tweet-id="test.props.tweetId"
              :tweet-url="test.props.tweetUrl ?? (test.props.tweetId ? undefined : tweetUrl)"
              :theme="test.props.theme"
              :align="test.props.align"
              :width="test.props.width"
              :cards="test.props.cards"
              :conversation="test.props.conversation"
              :lang="test.props.lang"
              :dnt="test.props.dnt"
              @tweet-load-error="(error: Error) => onTweetLoadError(test.name, error)"
              @tweet-load-success="(embedNode: HTMLDivElement) => onTweetLoadSuccess(test.name, embedNode)"
            >
              <template #loading v-if="test.hasCustomSlots">
                <div class="custom-loading">
                  <span>🔄 Custom Loading Slot...</span>
                </div>
              </template>

              <template #error="{ error }" v-if="test.hasCustomSlots">
                <div class="custom-error">
                  <span>❌ Custom Error Slot: {{ error.message }}</span>
                  <button type="button" class="retry-button" @click="tweetRefs[test.name]?.reload()">Retry</button>
                </div>
              </template>
            </vue-tweet>
          </div>

          <div v-if="test.hasCallbacks" class="callback-info">
            <strong>Callbacks:</strong>
            <span v-if="tweetStatuses[test.name] === 'success'" class="callback-status">✅ Loaded</span>
            <span v-else-if="tweetStatuses[test.name] === 'error'" class="callback-status">❌ Error: {{ tweetErrors[test.name]?.message }}</span>
            <span v-else class="callback-status">⏳ Waiting for tweet...</span>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.playground {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
  font-family: system-ui, -apple-system, sans-serif;
}

.header {
  text-align: center;
  margin-bottom: 30px;
}

.header h1 {
  color: #333;
  margin-bottom: 10px;
}

.header p {
  color: #666;
  font-size: 1.1em;
}

.navigation {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
  margin-bottom: 30px;
  padding: 20px;
  background: #f5f5f5;
  border-radius: 8px;
}

.navigation a {
  padding: 8px 16px;
  background: white;
  text-decoration: none;
  color: #333;
  border-radius: 4px;
  border: 1px solid #ddd;
  transition: all 0.2s;
}

.navigation a:hover {
  background: #e3f2fd;
  border-color: #1976d2;
}

.navigation a.active {
  background: #1976d2;
  color: white;
  border-color: #1976d2;
}

.content {
  margin-top: 30px;
}

.variation-header {
  text-align: left;
  margin-bottom: 30px;
  padding: 20px 24px;
  background: #f8f9fa;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.variation-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-bottom: 10px;
}

.variation-header h2 {
  margin: 0;
  color: #1f2937;
  font-size: 1.35em;
}

.variation-header h2.prop-title {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 1.25em;
  color: #0f172a;
}

.variation-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.meta-badge {
  padding: 3px 9px;
  border: 1px solid #dbe2ea;
  border-radius: 4px;
  background: white;
  font-size: 0.82em;
  color: #475569;
}

.meta-badge code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: #0f172a;
}

.variation-description {
  margin: 0;
  color: #4b5563;
  font-size: 0.98em;
  line-height: 1.55;
}

.variation-values {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #e5e7eb;
}

.variation-values-label {
  display: block;
  margin-bottom: 8px;
  font-size: 0.82em;
  font-weight: 600;
  color: #475569;
}

.value-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.value-chip {
  padding: 2px 7px;
  border: 1px solid #dbe2ea;
  border-radius: 4px;
  background: white;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.8em;
  color: #0f172a;
}

.tests-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
  gap: 30px;
}

.test-item {
  min-width: 0;
  border: 1px solid #ddd;
  border-radius: 8px;
  padding: 20px;
  background: white;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.test-item h3 {
  color: #333;
  margin-bottom: 10px;
  font-size: 1.2em;
}

.code-block {
  margin-bottom: 15px;
  border-radius: 6px;
  background: #1e2430;
  color: #e6edf3;
  overflow: hidden;
}

.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #161b24;
  border-bottom: 1px solid #2c3444;
  font-size: 0.78em;
  color: #9aa5b4;
}

.copy-button {
  padding: 3px 9px;
  border: 1px solid #394457;
  border-radius: 4px;
  background: #232a38;
  color: #e6edf3;
  font-size: 0.95em;
  cursor: pointer;
}

.copy-button:hover {
  background: #2e374a;
}

.code-snippet {
  margin: 0;
  padding: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.85em;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.hl-component {
  color: #4ec9b0;
}

.hl-tag {
  color: #79c0ff;
}

.hl-directive {
  color: #d2a8ff;
}

.hl-attr {
  color: #9cdcfe;
}

.hl-string {
  color: #a5d6ff;
}

.hl-expr {
  color: #ffa657;
}

.hl-punct {
  color: #8b949e;
}

.tweet-container {
  display: flow-root;
  margin: 20px 0;
  min-height: 200px;
}

.custom-loading {
  padding: 20px;
  text-align: center;
  background: #e3f2fd;
  border-radius: 4px;
  color: #1976d2;
}

.custom-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  text-align: center;
  background: #ffebee;
  border-radius: 4px;
  color: #c62828;
}

.retry-button {
  padding: 4px 10px;
  border: 1px solid #c62828;
  border-radius: 4px;
  background: white;
  color: #c62828;
  cursor: pointer;
}

.callback-info {
  margin-top: 15px;
  padding: 10px;
  background: #fff3e0;
  border-radius: 4px;
  font-size: 0.9em;
  color: #f57c00;
}

.callback-status {
  margin-left: 6px;
}

@media (max-width: 768px) {
  .tests-grid {
    grid-template-columns: 1fr;
  }
  
  .navigation {
    flex-direction: column;
    align-items: center;
  }
  
  .playground {
    padding: 10px;
  }
}
</style>
