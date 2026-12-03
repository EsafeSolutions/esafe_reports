<template>
  <section class="day-summary" :lang="language" :aria-busy="loading">
    <header><div><h1>{{ tr('Day summary') }}</h1><p>{{ tr('Your business in simple words') }}</p></div>
      <label>{{ tr('Language') }} <select v-model="language"><option value="en">English</option><option value="ta">தமிழ்</option><option value="si">සිංහල</option></select></label>
    </header>
    <div class="summary-filters">
      <label>{{ tr('Date') }}<input v-model="date" type="date" /></label>
      <label>{{ tr('Company') }}<select v-model="company"><option v-for="item in companies" :key="item.name" :value="item.name">{{ item.name }}</option></select></label>
      <button :disabled="loading || !online" @click="refresh">{{ tr('Refresh') }}</button>
    </div>
    <p v-if="loading" role="status">{{ tr('Loading…') }}</p>
    <p v-if="error" role="alert">{{ tr('Could not load this information. Please try again.') }}</p>
    <p v-if="!loading && !companies.length && !error">{{ tr('No companies available.') }}</p>
    <template v-if="!loading && company">
      <article><h2>{{ tr('Sales and returns') }}</h2>
        <template v-if="sales">
          <p>{{ tr('There were {0} sales invoices. Net sales were {1} before tax, after deducting returns.', count(sales.invoices), money(sales.net_sales, sales.currency)) }}</p>
          <p>{{ tr('Customers returned goods worth {0} across {1} return invoices.', money(sales.returns, sales.currency), count(sales.return_count)) }}</p>
          <p>{{ tr('The average sale was {0}. Sales including tax, after returns, were {1}.', money(sales.average_basket, sales.currency), money(sales.total_sales, sales.currency)) }}</p>
          <p v-if="sales.payments_available">{{ tr('Invoice payments: cash {0}, card {1}, bank {2}, other {3}. These include tax and exclude cash change and separate credit collections.', ...['cash','card','bank','other'].map(key => money(sales.payment_totals[key], sales.currency))) }}</p>
          <p v-else>{{ tr('Payment details are unavailable.') }}</p>
          <p v-if="sales.partial || sales.messages?.length" class="summary-warning">{{ tr('Some sales information is incomplete. These totals may not show the full day.') }}</p>
        </template><p v-else>{{ tr('Sales information is unavailable.') }}</p>
      </article>
      <article><h2>{{ tr('Profit') }}</h2>
        <template v-if="accounts?.profit_loss"><p>{{ tr(accounts.profit_loss.net_profit < 0 ? 'The posted accounts show a net loss of {0} for this day.' : 'The posted accounts show a net profit of {0} for this day.', money(Math.abs(accounts.profit_loss.net_profit))) }}</p>
        <p>{{ tr('Income was {0}, the cost of goods sold was {1}, and other expenses were {2}.', money(accounts.profit_loss.revenue), money(accounts.profit_loss.cost_of_goods_sold), money(accounts.profit_loss.expenses)) }}</p></template>
        <p v-else>{{ tr('Profit information is unavailable.') }}</p>
        <small>{{ tr('Profit uses posted accounting entries. POS sales may appear here later when their accounting entries are created.') }}</small>
      </article>
      <article><h2>{{ tr('Dues and money') }}</h2>
        <template v-if="accounts?.balances"><p>{{ tr('Net customer dues were {0}, and net supplier dues were {1}, at the end of the selected day. These balances include earlier days.', money(accounts.balances.receivables), money(accounts.balances.payables)) }}</p>
        <p>{{ tr('The cash and bank ledger balance was {0}. This is a balance, not the money collected during this day.', money(accounts.balances.cash_and_bank)) }}</p></template>
        <p v-else>{{ tr('Balance information is unavailable.') }}</p>
      </article>
      <article><h2>{{ tr('Stock situation') }}</h2><p v-if="accounts?.inventory">{{ tr('Current stock is valued at {0}. This is the stock value now, not historical stock for the selected day.', money(accounts.inventory.value)) }}</p><p v-else>{{ tr('Stock information is unavailable.') }}</p>
        <small>{{ tr('Stock value alone does not tell us which products are low or out of stock. Open Inventory to check product quantities.') }}</small>
      </article>
      <p class="summary-footnote">{{ tr('Only records you have permission to read are included. Unavailable information is not treated as zero.') }}</p>
      <p v-if="updated" class="summary-footnote">{{ tr('Updated') }} {{ updated.toLocaleTimeString(language) }}</p>
    </template>
  </section>
</template>
<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { mobileApi } from '@/lib/mobileApi'
import { ymd } from '@/lib/dateRanges'
import { summaryTranslations } from '@/lib/daySummary'
const props = defineProps({ online: { type: Boolean, default: true } })
let saved = 'en'
try { saved = localStorage.getItem('esafe-summary-language') || 'en' } catch {}
const language = ref(['en','ta','si'].includes(saved) ? saved : 'en'), date = ref(ymd(new Date())), companies = ref([]), company = ref('')
const sales = ref(null), accounts = ref(null), loading = ref(false), error = ref(false), updated = ref(null)
let sequence = 0, alive = true, timer
function tr(key, ...args) { let text = summaryTranslations[language.value]?.[key] || key; args.forEach((value, index) => { text = text.split(`{${index}}`).join(String(value)) }); return text }
function count(value) { return value == null ? '—' : new Intl.NumberFormat(language.value).format(value) }
function money(value, currency = accounts.value?.currency) { return value == null ? '—' : `${currency || ''} ${new Intl.NumberFormat(language.value, { maximumFractionDigits: 2 }).format(value)}` }
async function load() {
  const id = ++sequence
  sales.value = null; accounts.value = null; updated.value = null; error.value = false
  if (!company.value) return
  loading.value = true
  if (!props.online || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { error.value = true; loading.value = false; return }
  const params = { company: company.value, from_date: date.value, to_date: date.value }
  const results = await Promise.allSettled([mobileApi('lumen_reports.mobile_sales.get_summary', params), mobileApi('lumen_reports.mobile_accounting.get_summary', params)])
  if (!alive || id !== sequence) return
  if (results[0].status === 'fulfilled') sales.value = results[0].value
  if (results[1].status === 'fulfilled') accounts.value = results[1].value
  error.value = results.some(result => result.status === 'rejected')
  loading.value = false; updated.value = new Date()
}
async function refresh() {
  if (company.value) return load()
  loading.value = true; error.value = false
  try { companies.value = await mobileApi('lumen_reports.mobile_accounting.get_companies'); if (alive) company.value = companies.value[0]?.name || '' }
  catch { if (alive) error.value = true }
  finally { if (alive && !company.value) loading.value = false }
}
watch([company, date], load)
watch(() => props.online, load)
watch(language, value => { try { localStorage.setItem('esafe-summary-language', value) } catch {} })
onMounted(() => { refresh(); timer = setInterval(() => { if (document.visibilityState === 'visible' && props.online && !loading.value) load() }, 60000) })
onBeforeUnmount(() => { alive = false; sequence++; clearInterval(timer) })
</script>
<style scoped>
.day-summary { max-width: 1000px; margin: auto; padding: 24px; color: var(--text, #172b3a); line-height: 1.85; overflow-wrap: anywhere; }
header, .summary-filters { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
h1 { font-size: 28px; font-weight: 750; } h2 { font-size: 19px; font-weight: 700; margin-bottom: 10px; } p { margin: 10px 0; } header p { opacity: .7; }
label { display: flex; flex-direction: column; gap: 5px; font-size: 14px; } select, input, button { background: var(--panel, white); color: inherit; border: 1px solid var(--border, #d7dfe5); border-radius: 9px; padding: 9px 12px; max-width: 100%; } button { cursor: pointer; } button:disabled { opacity: .5; }
article { border: 1px solid var(--border, #d7dfe5); background: var(--panel, white); border-radius: 16px; padding: 22px; margin-bottom: 16px; } small, .summary-footnote { font-size: 13px; opacity: .75; } .summary-warning { color: #996000; } @media(max-width: 600px) { .day-summary { padding: 16px 0; } article { padding: 18px; } .summary-filters label { flex: 1; min-width: 130px; } }
</style>
