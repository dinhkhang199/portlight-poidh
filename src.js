import {createPublicClient, custom, formatEther, getAddress, isHash} from 'viem'
import {base} from 'viem/chains'
import {address, nft, zero, same, need, sample, loadDraft, read, verify, snapshot, owner, prepare, eventId} from './protocol.js'

const $ = id => document.getElementById(id)
const put = (id, text) => { $(id).textContent = text }
const toggle = (id, visible) => { $(id).hidden = !visible }
const eth = v => formatEther(v) + ' ETH'
const short = a => a.slice(0, 6) + '…' + a.slice(-4)
const clean = s => s.replace(/[\u202a-\u202e\u2066-\u2069]/gu, '�')
const newNode = (type, text, parent, css = '') => {
  const el = document.createElement(type)
  el.textContent = text
  el.className = css
  parent.append(el)
  return el
}
function explorer(parent, path, text) {
  const a = newNode('a', text + ' ↗', parent)
  a.href = 'https://basescan.org/' + path
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
}
let draft, wallet, pending, busy = false, lastHash = ''
function notice(text = '', error = false) {
  put('status', text)
  toggle('status', !!text || !!lastHash)
  $('status').classList.toggle('error', error)
  if (lastHash) explorer($('status'), 'tx/' + lastHash, ' Check transaction')
}
async function run(fn) {
  if (busy) return
  busy = true
  const controls = document.querySelectorAll('button, input')
  for (const c of controls) c.disabled = true
  try {
    await fn()
  } catch (e) {
    notice(e.code === 4001 ? 'Wallet request declined.' : String(e.shortMessage || e.message).slice(0, 245), true)
  } finally {
    for (const c of controls) c.disabled = false
    busy = false
  }
}
const onClick = (id, fn) => { $(id).onclick = () => run(fn) }
function show(tab) {
  for (const [k, panel] of Object.entries({new:'create',active:'manage',proof:'story'})) {
    $(k).setAttribute('aria-pressed', String(tab === k))
    toggle(panel, tab === k)
  }
  notice()
}
function disconnect() {
  wallet = pending = null
  $('review').close()
  put('connect', 'Connect wallet')
  put('fund', 'Connect to fund')
  for (const id of ['saved','overview','claims']) put(id, '')
  notice('Wallet or network changed. Reconnect on Base to continue.', true)
}
const providers = new Map()
window.addEventListener('eip6963:announceProvider', e => {
  if (e.detail?.info?.rdns === 'io.metamask') providers.set(e.detail.info.uuid, e.detail.provider)
})
window.dispatchEvent(new Event('eip6963:requestProvider'))
const seen = new WeakSet()
async function connect() {
  need(window.top === window.self, 'Open Portlight in its own tab.')
  need(providers.size <= 1, 'Multiple MetaMask providers detected. Enable only one.')
  const provider = providers.values().next().value || window.ethereum
  need(provider?.request, 'Open this page with MetaMask on Base. You can review drafts without a wallet.')
  const [a] = await provider.request({method:'eth_requestAccounts'})
  const client = createPublicClient({chain:base, transport:custom(provider, {retryCount:0}), cacheTime:0})
  const account = await verify(client, getAddress(a))
  if (!seen.has(provider)) {
    for (const ev of ['chainChanged','accountsChanged','disconnect']) provider.on?.(ev, disconnect)
    seen.add(provider)
  }
  wallet = {account, client, provider}
  put('connect', short(account) + ' · Disconnect')
  put('fund', 'Review funding →')
  notice('Supported smart account on Base · ' + account)
  return wallet
}
async function check(w) {
  const [a] = await w.provider.request({method:'eth_accounts'})
  need(wallet === w && same(w.account, a) && await w.client.getChainId() === 8453, 'Wallet changed. Reconnect on Base.')
}
async function load() {
  draft = undefined
  toggle('ticket', false)
  notice('Checking draft bytes against the link…')
  draft = await loadDraft($('url').value)
  $('original').href = 'https://poidh.xyz/d/' + draft.cid
  put('kind', (draft.open ? 'Open' : 'Solo') + ' · CID verified')
  put('title', draft.title)
  put('text', draft.description)
  put('amount', eth(draft.value))
  put('net', eth(draft.value - draft.value * 250n / 10000n))
  $('brief').open = false
  toggle('ticket', true)
  notice()
}
$('url').oninput = () => { draft = null; toggle('ticket', false); notice() }
$('import').onsubmit = e => { e.preventDefault(); run(load) }
onClick('example', async () => { $('url').value = 'https://poidh.xyz/d/' + sample; await load() })
onClick('new', () => show('new'))
onClick('proof', () => show('proof'))
onClick('active', async () => { show('active'); if (wallet) await recent() })
onClick('connect', async () => {
  if (wallet) { disconnect(); notice('Disconnected from this page.'); return }
  await connect()
  if (!$('manage').hidden) await recent()
})
onClick('fund', async () => {
  need(draft, 'Review a draft first.')
  if (!wallet) return connect()
  return review({draft})
})
async function recent() {
  const w = wallet
  const rows = await read(w.client, 'getBountiesByUser', w.account, 0n)
  if (wallet !== w) return
  put('saved', '')
  for (const b of rows.filter(b => same(b.issuer, w.account))) {
    const btn = newNode('button', '#' + b.id + ' ' + clean(b.name.slice(0, 30)), $('saved'), 'link')
    btn.onclick = () => run(() => inspect(b.id))
  }
}
$('lookup').onsubmit = e => {
  e.preventDefault()
  run(async () => { if (!wallet) await connect(); await inspect(BigInt($('number').value)) })
}
async function inspect(id) {
  const w = wallet
  await check(w)
  put('overview', '')
  put('claims', '')
  $('number').value = id.toString()
  notice('Reading Base contract #' + id + '…')
  const b = await snapshot(w.client, id)
  const mine = same(b.issuer, w.account)
  await check(w)
  const box = $('overview')
  newNode('span', '#' + id + ' · ' + (mine ? 'Issued by you' : 'View only'), box, 'tag')
  newNode('h2', clean(b.title), box)
  newNode('p', eth(b.amount) + ' remaining · ' + b.issuer, box)
  const details = newNode('details', '', box)
  newNode('summary', 'Bounty brief', details)
  newNode('div', clean(b.description), details, 'body')
  notice()
  if (b.won) {
    const dest = await owner(w.client, b.won)
    const correct = same(dest, b.issuer)
    newNode('p', 'Winner · claim #' + b.won + ' by ' + b.winner, box)
    newNode('p', 'NFT owner · ' + dest, box)
    explorer(box, 'token/' + nft + '?a=' + b.won, 'Inspect winning NFT')
    notice(correct ? 'Confirmed · the winning NFT belongs to the issuing account.' : 'Current NFT owner differs from the issuer. Check its transfer history.', !correct)
    return
  }
  if (!b.amount || !same(b.winner,zero)) { notice('Closed without a winning claim.'); return }
  const options = $('claims')
  const when = new Date(Number(b.deadline) * 1000).toLocaleString()
  if (b.vote) newNode('p', 'Voting on #' + b.vote + ' until ' + when + ' · Yes ' + eth(b.yes) + ' / No ' + eth(b.no), box)
  function claimCard(c) {
    need(c.bountyId === id && c.id > 0n, 'Claim belongs to a different bounty.')
    const row = newNode('article', '', options, 'claim')
    newNode('h3', '#' + c.id + ' · ' + clean(c.name), row)
    newNode('div', c.issuer, row, 'hint')
    newNode('div', clean(c.description), row, 'body')
    explorer(row, 'token/' + nft + '?a=' + c.id, 'Inspect claim NFT')
    if (mine && (!b.vote || b.vote === c.id)) {
      const button = newNode('button', b.vote ? 'Review vote result' : b.shared ? 'Review nomination' : 'Review winner', row, 'compact')
      button.onclick = () => run(() => review({id,claim:c.id}))
    }
  }
  async function single(n) {
    const [claimId,issuer,bountyId,,name,description] = await read(w.client,'claims',n)
    await check(w)
    need(n === claimId && n > 0n && bountyId === id, 'Enter an on-chain claim ID for this bounty.')
    put('claims','')
    claimCard({id:n,issuer,bountyId,name,description})
    notice()
  }
  if (b.vote) return single(b.vote)
  const all = (await read(w.client,'getClaimsByBountyId',id,0n)).filter(c => c.id > 0n)
  await check(w)
  if (!all.length) { newNode('p','No claims yet. Inspect again after a submission.',box); return }
  const form = newNode('form','',box,'field')
  const search = newNode('input','',form)
  search.inputMode = 'numeric'
  search.required = true
  search.pattern = '[0-9]{1,19}'
  search.placeholder = 'Any on-chain claim ID'
  search.setAttribute('aria-label',search.placeholder)
  newNode('button','Find claim',form)
  form.onsubmit = e => { e.preventDefault(); run(() => single(BigInt(search.value))) }
  newNode('p','Showing the latest ten at most. Look up older claims by contract ID. Verify the NFT evidence before selecting a winner.',box,'hint')
  all.forEach(claimCard)
}
async function review(action) {
  need(!lastHash, 'Check your previous transaction before doing anything else.')
  const w = wallet
  await check(w)
  notice('Simulating on Base…')
  const plan = await prepare(w.client, w.account, action)
  await check(w)
  const {method,line,gas,tx} = plan
  put('reviewBody', ['From ' + w.account, 'To poidh V3 ' + address, 'Method ' + method, 'Send ' + eth(BigInt(tx.value)) + ' plus gas', 'Estimated gas units ' + gas, clean(line), action.draft?.description || ''].join('\n\n'))
  pending = {plan, action, w}
  notice()
  $('review').showModal()
}
$('back').onclick = () => $('review').close()
$('review').onclose = () => { pending = null }
onClick('send', async () => {
  const {plan, action, w} = pending
  $('review').close()
  notice('Checking wallet and simulation again…')
  const current = await prepare(w.client,w.account,action)
  await check(w)
  need(current.line === plan.line && JSON.stringify(current.tx) === JSON.stringify(plan.tx), 'The proposed action changed. Review again.')
  need(wallet === w && !lastHash,'Account changed or transaction pending.')
  const hash = await w.provider.request({method:'eth_sendTransaction',params:[{...current.tx,chainId:'0x2105'}]})
  need(isHash(hash),'Unexpected wallet response. Check activity before retrying.')
  lastHash = hash
  notice('Waiting for the Base receipt.')
  const receipt = await w.client.waitForTransactionReceipt({hash,timeout:100000,confirmations:2})
  need(same(receipt.transactionHash,hash) && same(receipt.to,address) && same(receipt.from,w.account) && receipt.status === 'success','Receipt changed or failed. Inspect it before continuing.')
  const id = action.draft ? eventId(receipt,'BountyCreated',w.account) : action.id
  await check(w)
  show('active')
  await inspect(id)
  if (action.draft) notice('Funded on Base · save on-chain bounty #' + id + '.')
  else if (current.method === 'submitClaimForVote') notice('Nominated claim #' + action.claim + '. Return after voting ends.')
  else if (current.method === 'resolveVote' && !(await snapshot(w.client,id)).won) notice('Vote did not pass. The bounty remains open.')
  lastHash = ''
})
