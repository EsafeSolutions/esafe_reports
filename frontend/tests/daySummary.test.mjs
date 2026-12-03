import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summaryTranslations } from '../src/lib/daySummary.js'
test('Tamil and Sinhala summaries translate every sentence and preserve financial placeholders', () => {
  const source = readFileSync(new URL('../src/components/DaySummary.vue', import.meta.url), 'utf8')
  const keys = [...source.matchAll(/(?:tr\(|\? |: )'([^']+)'/g)].map(match => match[1]).filter(key => key.includes(' ') || ['Profit','Language','Date','Company','Refresh','Loading…','Updated'].includes(key))
  for (const language of ['ta','si']) {
    for (const key of keys) assert.ok(summaryTranslations[language][key], `${language}: ${key}`)
    for (const [key, value] of Object.entries(summaryTranslations[language])) {
      assert.deepEqual([...value.matchAll(/\{\d+\}/g)].map(m => m[0]).sort(), [...key.matchAll(/\{\d+\}/g)].map(m => m[0]).sort())
    }
  }
})
