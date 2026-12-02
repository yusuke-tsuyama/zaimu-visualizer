// Supabase の保存データを JSON で書き出すバックアップスクリプト（読み取りのみ）。
// 使い方: プロジェクトのフォルダで  node scripts/export-backup.mjs
// 出力先: ~/Backups/zaimu-visualizer_YYYYMMDD/（リポジトリの外）
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function loadEnv(path) {
  const env = {}
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
  return env
}

const env = loadEnv(join(process.cwd(), '.env.local'))
const base = (env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '').replace(/\/rest\/v1$/, '')
const key = env.SUPABASE_SERVICE_ROLE_KEY
if (!base || !key) {
  console.error('.env.local に NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が見つかりません。')
  console.error('プロジェクトのフォルダ（.env.local がある場所）で実行してください。')
  process.exit(1)
}

const headers = { apikey: key, Authorization: `Bearer ${key}` }
const TABLES = ['analysis_projects', 'financial_statements', 'ai_comments', 'uploaded_files']
const PAGE = 1000

async function fetchAll(table) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const res = await fetch(`${base}/rest/v1/${table}?select=*&order=id.asc`, {
      headers: { ...headers, 'Range-Unit': 'items', Range: `${from}-${from + PAGE - 1}` },
    })
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    const page = await res.json()
    rows.push(...page)
    if (page.length < PAGE) break
  }
  return rows
}

const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const outDir = join(homedir(), 'Backups', `zaimu-visualizer_${stamp}`)
mkdirSync(outDir, { recursive: true })

const counts = {}
for (const t of TABLES) {
  const rows = await fetchAll(t)
  writeFileSync(join(outDir, `${t}.json`), JSON.stringify(rows, null, 2))
  counts[t] = rows.length
  console.log(`${t}: ${rows.length} 件`)
}

// テーブル定義（列名・型）も控えとして保存する
const spec = await fetch(`${base}/rest/v1/`, { headers })
if (spec.ok) writeFileSync(join(outDir, '_table-definitions.json'), JSON.stringify(await spec.json(), null, 2))
writeFileSync(join(outDir, '_counts.json'), JSON.stringify({ exportedAt: new Date().toISOString(), counts }, null, 2))

console.log(`\n保存先: ${outDir}`)
