<script setup lang="ts">
import { nextTick, computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { MButton, MButtonGroup, MButtonGroupItem } from 'material/vue'
import {
  Search, ChevronLeft, ChevronRight, ArrowLeftRight, Route,
  X,
  Contrast,
  Sun,
  Moon,
  Plus,
  Minus,
  Maximize,
  Layers,
  MapPin,
  Check,
} from '@lucide/vue'
import { createRouter, estimate, type Step } from './route'
import { fetchData, createMap, download, type Room } from './map'

const themes = [
  { id: 'system', label: 'Системная', icon: Contrast },
  { id: 'light', label: 'Светлая', icon: Sun },
  { id: 'dark', label: 'Тёмная', icon: Moon },
]
const theme = ref(
  themes.find((t) => t.id === localStorage.theme)?.id ?? 'system',
)
const portrait = matchMedia('(max-width: 640px) and (orientation: portrait)')
const verticalFloors = ref(portrait.matches)
const syncFloors = () => {
  verticalFloors.value = portrait.matches
}
const media = matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(media.matches)
const sync = () => (systemDark.value = media.matches)
const dark = computed(() =>
  theme.value === 'system' ? systemDark.value : theme.value === 'dark',
)
const menu = ref(false)
const target = ref<HTMLElement>()
const floor = ref(1)
const query = ref('')
const selected = shallowRef<Room>()
const data = shallowRef<Awaited<ReturnType<typeof download>>>([])
const failed = ref(false)
let map: ReturnType<typeof createMap>

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s№-]/g, '')
    .replaceAll('ё', 'е')
const roomOrder = new Intl.Collator('ru', { numeric: true })
const searchIndex = computed(() =>
  (data.value.filter(f => f.get('kind') === 'rooms') as Room[])
    .map(room => ({
      room,
      number: normalize(room.get('number') || ''),
      text: normalize([room.get('number'), room.get('name')].join(' ')),
    }))
    .sort((a, b) => roomOrder.compare(String(a.room.get('number')), String(b.room.get('number')))),
)
const results = computed(() => {
  const q = normalize(query.value)
  if (!q) return []
  // Preserve numeric order within each floor and match priority.
  const groups = Array.from({ length: 6 }, (): Room[] => [])
  for (const { room, number, text } of searchIndex.value) {
    if (!text.includes(q)) continue
    const base = room.get('floor') === floor.value ? 0 : 3
    const rank = number === q ? 0 : number.startsWith(q) ? 1 : 2
    groups[base + rank].push(room)
  }
  return groups.flat()
})

const batchSize = 24
const limit = ref(batchSize)
const resultList = ref<HTMLElement>()
watch(results, () => {
  limit.value = batchSize
  resultList.value?.scrollTo(0, 0)
})
function loadMore() {
  const list = resultList.value
  if (list && list.scrollTop + list.clientHeight >= list.scrollHeight - 200)
    limit.value += batchSize
}

// Mobile keyboards may keep the entire query in composition until submission.
function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value
}

const from = shallowRef<Room>()
const to = shallowRef<Room>()
const steps = shallowRef<Step[]>([])
const index = ref(0)
const message = ref('')
const planning = computed(() => !!(from.value || to.value))
const complete = computed(() => !!(from.value && to.value))
const placeholder = computed(() => !planning.value ? 'Найти кабинет' : from.value ? 'Куда?' : 'Откуда?')
const title = (room: Room) => room.get('number') || room.get('name')
const roomId = (room: Room) => Number(String(room.getId()).slice('rooms'.length))
let router: ReturnType<typeof createRouter> | undefined
let revision = 0

function reset() {
  revision++
  from.value = to.value = undefined
  steps.value = []
  message.value = ''
  map.draw([], 0)
  choose()
}
function begin(room: Room, origin: boolean) {
  if (origin) from.value = room
  else to.value = room
  selected.value = undefined
  map.fit()
}
async function buildRoute(a: Room, b: Room) {
  const request = ++revision
  from.value = a
  to.value = b
  steps.value = []
  map.draw([], 0)
  if (a === b) {
    message.value = 'Это один и тот же кабинет'
    return
  }
  message.value = 'Строим маршрут…'
  try {
    if (!router) {
      const [points, paths] = await Promise.all([fetchData('waypoints'), fetchData('paths')])
      if (request !== revision) return
      router = createRouter(points.features, paths.features)
    }
    steps.value = router(roomId(a), roomId(b))
  } catch {
    if (request === revision) message.value = 'Ошибка загрузки маршрута'
    return
  }
  message.value = steps.value.length ? '' : 'Нет пути между кабинетами'
  if (steps.value.length) showStep(0)
}
function showStep(i: number) {
  index.value = i
  changeFloor(steps.value[i].floor)
}
const summary = computed(() => {
  const { metres, seconds } = estimate(steps.value)
  const distance = metres > 0 && metres < 1 ? '< 1' : Math.round(metres)
  const time = seconds < 60
    ? Math.ceil(seconds) + ' с'
    : Math.round(seconds / 6) / 10 + ' мин'
  return '≈ ' + distance + ' м · ' + time.replace('.', ',')
})
const instruction = computed(() => {
  const step = steps.value[index.value]
  if (!step) return message.value
  if (floor.value !== step.floor) return 'Вернуться на ' + step.floor + ' этаж'
  const next = steps.value[index.value + 1]
  if (!next) return step.points.length === 1 && steps.value.length === 1 ? 'Общая дверь' : 'До двери Б'
  return (next.floor > step.floor ? 'Вверх на ' : 'Вниз на ') + next.floor + ' этаж'
})

function changeFloor(n: number, room?: Room) {
  if (steps.value.length) {
    const i = steps.value.findIndex(step => step.floor === n)
    if (steps.value[index.value].floor !== n && i >= 0) index.value = i
    map.draw([], 0)
    if (steps.value[index.value].floor === n)
      nextTick(() => map.draw(steps.value, index.value))
  }
  selected.value = room
  floor.value = n
  map.show(
    data.value.filter((f) => f.get('floor') === n),
    n,
    room,
  )
}
function choose(room?: Room) {
  query.value = ''
  if (planning.value) {
    if (room && !complete.value) buildRoute(from.value ?? room, to.value ?? room)
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    return
  }
  if (room && room.get('floor') !== floor.value) {
    changeFloor(room.get('floor'), room)
  } else {
    selected.value = room
    if (room) map.fit(room)
  }
  if (document.activeElement instanceof HTMLInputElement)
    document.activeElement.blur()
}
function setTheme(id: string) {
  theme.value = id
  localStorage.theme = id
  menu.value = false
}
async function load() {
  failed.value = false
  try {
    data.value = await download()
    changeFloor(map.initialFloor)
  } catch {
    failed.value = true
  }
}
watch([dark, selected], () => map.paint(dark.value, selected.value))
onMounted(() => {
  portrait.addEventListener('change', syncFloors)
  media.addEventListener('change', sync)
  map = createMap(target.value!, choose)
  map.paint(dark.value)
  load()
})
onUnmounted(() => {
  portrait.removeEventListener('change', syncFloors)
  media.removeEventListener('change', sync)
  map.dispose()
})
</script>

<template>
  <main
    :class="{ dark }"
    @keydown.esc="
      menu = false;
      reset()
    "
  >
    <div
      ref="target"
      class="map"
      tabindex="0"
      aria-label="План этажа"
      @pointerdown="
        menu = false;
        query = ''
      "
    ></div>
    <header>
      <section class="search panel">
        <div v-if="planning" class="journey">
          <div class="bar">
            <Route :size="18" />
            <span>
              {{ from ? title(from) : 'Откуда' }} → {{ to ? title(to) : 'Куда' }}
              <small v-if="steps.length" class="estimate">{{ summary }}</small>
            </span>
            <button v-if="from && to" aria-label="Поменять местами" @click="buildRoute(to, from)"><ArrowLeftRight :size="18" /></button>
            <button aria-label="Закрыть маршрут" @click="reset"><X /></button>
          </div>
          <div v-if="complete" class="bar" role="status">
            <button v-if="steps.length" :disabled="!index" aria-label="Назад" @click="showStep(index - 1)"><ChevronLeft /></button>
            <button v-if="steps.length" class="action" @click="showStep(index)">{{ instruction }}</button>
            <span v-else>{{ message }}</span>
            <button v-if="steps.length" :disabled="index === steps.length - 1" aria-label="Далее" @click="showStep(index + 1)"><ChevronRight /></button>
          </div>
        </div>
        <div v-if="!complete" class="bar">
          <Search :size="20" />
          <input
            :value="query"
            @input="onInput"
            @compositionend="onInput"
            :placeholder="placeholder"
            :aria-label="placeholder"
            @focus="
              menu = false;
              selected = undefined
            "
            @keydown.enter="!$event.isComposing && results[0] && choose(results[0])"
          />
          <button v-if="query" aria-label="Очистить" @click="query = ''">
            <X />
          </button>
        </div>
        <div v-if="query.trim()" ref="resultList" class="results" @scroll="loadMore">
          <button
            v-for="room in results.slice(0, limit)"
            :key="room.getId()"
            @click="choose(room)"
          >
            <MapPin :size="19" />
            <span
              >{{ room.get('number')
              }}<small>{{ room.get('name') }}</small></span
            >
            <small>{{ room.get('floor') }} этаж</small>
          </button>
          <p v-if="!results.length">
            {{ data.length ? 'Ничего не найдено' : failed ? 'Нет данных' : 'Загружаем кабинеты…' }}
          </p>
        </div>
      </section>
      <button
        class="panel theme"
        aria-label="Тема оформления"
        :aria-expanded="menu"
        @click="
          menu = !menu;
          query = ''
        "
      >
        <component :is="themes.find((t) => t.id === theme)?.icon" />
      </button>
      <div v-if="menu" class="panel menu">
        <button
          v-for="t in themes"
          :key="t.id"
          @click="setTheme(t.id)"
          :aria-pressed="theme === t.id"
        >
          <component :is="t.icon" :size="20" />{{ t.label
          }}<Check v-if="theme === t.id" :size="18" />
        </button>
      </div>
    </header>
    <aside v-if="selected" class="panel">
      <MapPin /><span
        ><b>{{ selected.get('number') }}</b> {{ selected.get('name')
        }}<small>{{ floor }} этаж</small></span
      >
      <button class="action" @click="begin(selected, true)">Отсюда</button>
      <button class="action" @click="begin(selected, false)">Сюда</button>
      <button aria-label="Закрыть" @click="choose()"><X /></button>
    </aside>
    <div v-if="!data.length" class="panel status" role="status">
      <template v-if="failed"
        >Не удалось загрузить карту
        <MButton @click="load">Повторить</MButton></template
      >
      <template v-else>Загружаем карту…</template>
    </div>
    <template v-else>
      <nav class="panel" aria-label="Этаж">
        <span><Layers :size="20" />Этаж</span>
        <MButtonGroup
          :key="String(verticalFloors)"
          :orientation="verticalFloors ? 'vertical' : 'horizontal'"
          kind="connected"
          selection="single"
          required
          equal-width
          variant="tonal"
          aria-label="Выбор этажа"
          :value="String(floor)"
          @change="changeFloor(Number($event.detail.value))"
        >
          <MButtonGroupItem
            v-for="n in verticalFloors ? [6, 5, 4, 3, 2, 1] : 6"
            :key="n"
            :value="String(n)"
            :label="String(n)"
          />
        </MButtonGroup>
      </nav>
      <div class="tools">
        <div class="panel">
          <button aria-label="Приблизить" @click="map.zoom(1)"><Plus /></button>
          <button aria-label="Отдалить" @click="map.zoom(-1)"><Minus /></button>
        </div>
        <button
          class="panel"
          aria-label="Показать весь этаж"
          @click="map.fit()"
        >
          <Maximize :size="21" />
        </button>
      </div>
    </template>
  </main>
</template>
