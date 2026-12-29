<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import VueTweet, { type TweetProps } from './vue-tweet.vue'

interface TestConfig {
  name: string
  props: Partial<TweetProps>
  hasCustomSlots?: boolean
  hasCallbacks?: boolean
}

interface VariationConfig {
  title: string
  description: string
  tests: TestConfig[]
}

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

function updateHash() {
  currentHash.value = window.location.hash.slice(1) || 'themes'
}

onMounted(() => {
  window.addEventListener('hashchange', updateHash)
})

onUnmounted(() => {
  window.removeEventListener('hashchange', updateHash)
})

const tweetUrl = 'https://x.com/vuejs/status/1753678159067881809'

const variations = computed((): Record<string, VariationConfig> => {
  return {
    themes: {
      title: 'Theme Variations',
      description: 'Test light and dark themes',
      tests: [
        { name: 'Light Theme', props: { theme: 'light' } },
        { name: 'Dark Theme', props: { theme: 'dark' } },
        { name: 'System Theme', props: { theme: 'system' } },
      ]
    },
    alignment: {
      title: 'Alignment Variations',
      description: 'Test different alignment options',
      tests: [
        { name: 'Left Aligned', props: { align: 'left' } },
        { name: 'Center Aligned', props: { align: 'center' } },
        { name: 'Right Aligned', props: { align: 'right' } },
        { name: 'No Alignment (undefined)', props: {} },
      ]
    },
    width: {
      title: 'Width Variations',
      description: 'Test different width settings',
      tests: [
        { name: 'Auto Width', props: { width: 'auto' } },
        { name: 'Minimum Width (250px)', props: { width: 250 } },
        { name: 'Medium Width (400px)', props: { width: 400 } },
        { name: 'Maximum Width (550px)', props: { width: 550 } },
      ]
    },
    cards: {
      title: 'Cards Variations',
      description: 'Test card visibility options',
      tests: [
        { name: 'Cards Visible', props: { cards: 'visible', tweetUrl: "https://x.com/TheBabylonBee/status/1945287318044025338" } },
        { name: 'Cards Hidden', props: { cards: 'hidden', tweetUrl: "https://x.com/TheBabylonBee/status/1945287318044025338" } },
      ]
    },
    conversation: {
      title: 'Conversation Variations',
      description: 'Test conversation thread options',
      tests: [
        { name: 'Show All Conversations', props: { conversation: 'all' } },
        { name: 'Hide Conversations', props: { conversation: 'none' } },
      ]
    },
    languages: {
      title: 'Language Variations',
      description: 'Test different language settings',
      tests: [
        { name: 'English', props: { lang: 'en' } },
        { name: 'Spanish', props: { lang: 'es' } },
      ]
    },
    dnt: {
      title: 'DNT Variations',
      description: 'Test the Do Not Track privacy option',
      tests: [
        // Only one card: widgets.js applies DNT page-globally, so a dnt=false
        // embed next to this one would report dnt=true anyway
        { name: 'DNT Enabled', props: { dnt: true } },
      ]
    },
    tweetId: {
      title: 'Tweet ID Variations',
      description: 'Test using tweetId prop instead of tweetUrl',
      tests: [
        { name: 'Vue.js Tweet by ID', props: { tweetId: '1753678159067881809' } },
        { name: 'BabylonBee Tweet by ID', props: { tweetId: '1945287318044025338' } },
        { name: 'Tweet ID with Theme', props: { tweetId: '1753678159067881809', theme: 'dark' } },
        { name: 'Tweet ID with Alignment', props: { tweetId: '1945287318044025338', align: 'center' } },
      ]
    },
    slots: {
      title: 'Slot Variations',
      description: 'Test custom loading and error slots',
      tests: [
        { name: 'Custom Loading Slot', props: {}, hasCustomSlots: true },
        { name: 'Custom Error Slot (use invalid URL)', props: { tweetUrl: 'https://invalid-url' }, hasCustomSlots: true },
      ]
    },
    callbacks: {
      title: 'Callback Variations',
      description: 'Test success and error callbacks',
      tests: [
        { name: 'Success Callback', props: {}, hasCallbacks: true },
        { name: 'Error Callback (invalid URL)', props: { tweetUrl: 'https://invalid-url' }, hasCallbacks: true },
      ]
    },
    errors: {
      title: 'Error Handling',
      description: 'Test validation errors and URL parsing',
      tests: [
        { name: 'Invalid URL', props: { tweetUrl: 'https://invalid-url' }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'Both ID and URL', props: { tweetId: '1753678159067881809', tweetUrl }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'Non-numeric ID', props: { tweetId: 'not-a-number' }, hasCustomSlots: true, hasCallbacks: true },
        { name: 'URL with Query String', props: { tweetUrl: `${tweetUrl}?s=20&t=abc123` }, hasCustomSlots: true, hasCallbacks: true },
      ]
    },
    combined: {
      title: 'Combined Variations',
      description: 'Test combinations of multiple props',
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
        <h2>{{ currentVariation.title }}</h2>
        <p>{{ currentVariation.description }}</p>
      </div>

      <div class="tests-grid">
        <div 
          v-for="test in currentVariation.tests" 
          :key="test.name"
          class="test-item"
        >
          <h3>{{ test.name }}</h3>
          <div class="test-props">
            <strong>Props:</strong> {{ Object.keys(test.props).length ? JSON.stringify(test.props) : 'Default props' }}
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
  text-align: center;
  margin-bottom: 30px;
  padding: 20px;
  background: #f8f9fa;
  border-radius: 8px;
}

.variation-header h2 {
  color: #333;
  margin-bottom: 10px;
}

.variation-header p {
  color: #666;
  font-size: 1.1em;
}

.tests-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
  gap: 30px;
}

.test-item {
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

.test-props {
  margin-bottom: 15px;
  padding: 10px;
  background: #f8f9fa;
  border-radius: 4px;
  font-size: 0.9em;
  color: #666;
}

.tweet-container {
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
  padding: 20px;
  text-align: center;
  background: #ffebee;
  border-radius: 4px;
  color: #c62828;
}

.retry-button {
  display: inline-block;
  margin-left: 10px;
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
