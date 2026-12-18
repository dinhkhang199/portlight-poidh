import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {parseEther} from 'viem'
import {cidFrom, sample, checkedDraft, verify, eventId, prepare, marker, address, accounts, identify, verifyAccount} from '../protocol.js'

const url = 'https://poidh.xyz/d/' + sample
const bytes = fs.readFileSync(new URL('../docs/sample.json',import.meta.url))
test('sample bytes are pinned to the exact IPFS CID', () => {
  assert.equal(cidFrom(' '+url+'/ '),sample)
  const draft = checkedDraft(bytes,sample)
  assert.equal(draft.title,'Visualize the global Base economy')
  assert.equal(draft.value,parseEther('0.004'))
  assert.ok(Object.isFrozen(draft))
})
test('rejects alternate origins, paths and hidden overrides', () => {
  for (const input of [url+'?amount=2',url+'#x',url.replace('xyz','xyz.invalid'),url.replace('https','http'),url.replace('/d/','/d/../d/'),url.replace('poidh','alice@poidh')]) {
    assert.throws(() => cidFrom(input))
  }
})
test('rejects mutated or oversized drafts', () => {
  const changed = Buffer.from(bytes)
  changed[88] ^= 1
  assert.throws(() => checkedDraft(changed,sample),/content hash/)
  assert.throws(() => checkedDraft(new Uint8Array(64000),sample),/64 KB/)
})
test('no call on another chain', async () => {
  await assert.rejects(verify({getChainId:async()=>1}, address),/Base mainnet/)
})
test('wrong account code or protocol code prevents simulation', async () => {
  for(const code of [undefined,'0x1234',marker]){
    const stub = {getChainId:async()=>8453,getCode:async()=>code,readContract:async()=>address}
    await assert.rejects(prepare(stub,address,{draft:checkedDraft(bytes,sample)}),code===marker?/poidh deployment/:/MetaMask/)
  }
})
test('missing or failed event cannot identify a created bounty', () => {
  assert.throws(() => eventId({status:'reverted'},'BountyCreated',address),/reverted/)
  assert.throws(() => eventId({status:'success',logs:[]},'BountyCreated',address),/Event not found/)
})

test('three distinct exact Base implementation markers', () => {
  assert.equal(new Set(accounts.map(m => m.address)).size, 3)
  for (const m of accounts) {
    assert.match(m.marker, /^0xef0100[0-9a-f]{40}$/)
    assert.equal(identify(m.marker.toUpperCase()), m)
    assert.throws(() => identify(m.marker+'00'))
    assert.throws(() => identify(m.marker.slice(0,-2)))
  }
  for (const code of ['0x', '0xef0100'+'0'.repeat(40), '0x60006000', null]) assert.throws(() => identify(code))
})
test('an unknown delegation cannot trigger another contract read', async () => {
  const calls = []
  await assert.rejects(verifyAccount({
    getChainId:async()=>8453,
    getCode:async ({address})=>{calls.push(address);return '0xef0100'+'9'.repeat(40)}
  },address), /existing/)
  assert.deepEqual(calls,[address])
})
test('checks only the matching implementation and the protocol', async () => {
  for (const m of accounts) {
    const calls = []
    const me = '0x'+'5'.repeat(40)
    const client = {
      getChainId:async()=>8453, readContract:async()=>address,
      getCode:async ({address})=>{calls.push(address);return address===me ? m.marker : '0x00'}
    }
    await assert.rejects(verifyAccount(client,me), /poidh deployment/)
    assert.deepEqual(calls,[me,address,m.address])
  }
})
