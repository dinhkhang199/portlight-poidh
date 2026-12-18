// This process launches its own isolated Anvil fork. There is no RPC override for writes.
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {createPublicClient,createWalletClient,http,encodeFunctionData,parseEther,formatEther,toHex,sha256} from 'viem'
import {base} from 'viem/chains'
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts'
import abi from '../poidh.json' with {type:'json'}
import {sample,verify,checkedDraft,prepare,read,snapshot,owner,accounts,address,eventId,same} from '../protocol.js'
const probe=createServer().listen(0,'127.0.0.1')
await once(probe,'listening')
const port=probe.address().port
probe.close()
await once(probe,'close')
const url='http://127.0.0.1:'+port
const bin=process.env.ANVIL_BIN||'anvil'
const fork=process.env.BASE_READ_RPC||'https://mainnet.base.org'
const block=process.env.BASE_FORK_BLOCK||'71520637'
const server=spawn(bin,['--host','127.0.0.1','--port',String(port),'--accounts','0','--silent','--hardfork','prague','--fork-url',fork,'--fork-block-number',block,'--chain-id','8453'],{windowsHide:true,stdio:['ignore','ignore','pipe']})
server.on('error',e=>console.error(e.code))
server.stderr.on('data',b=>console.error(String(b).replaceAll(fork,'<read-only source>').slice(-430)))
const transport=http(url,{timeout:30000,retryCount:0})
const pub=createPublicClient({chain:base,transport,cacheTime:0})
const generic=(method,params=[])=>pub.request({method,params})
try{
 let live=false
 for(let i=0;i<75;i++){
  if(server.exitCode!==null)break
  try{if((await generic('web3_clientVersion')).toLowerCase().includes('anvil')){live=true;break}}catch{}
  await wait(400)
 }
 assert(live && server.pid,'Local Anvil not ready.')
 assert.equal(await pub.getChainId(),8453)
 console.log('Local Anvil • Base fork at',block)
 for (const model of accounts) {
  const delegate=model.address
  const [issuer,worker,backer]=Array.from({length:3},()=>createWalletClient({account:privateKeyToAccount(generatePrivateKey()),chain:base,transport}))
  const me=issuer.account.address
  for(const wallet of [issuer,worker,backer])await generic('anvil_setBalance',[wallet.account.address,toHex(parseEther('1'))])
  const receipt=async hash=>{
   const r=await pub.waitForTransactionReceipt({hash,timeout:20000,pollingInterval:150})
   assert.equal(r.status,'success')
   return r
  }
  const auth=await issuer.signAuthorization({contractAddress:delegate,executor:'self'})
  await receipt(await issuer.sendTransaction({to:me,data:'0x',authorizationList:[auth],gas:200000n}))
  assert.equal(await verify(pub,me),me)
  console.log(model.name, '• local EIP-7702 authorization • account', me, '• delegate', delegate)
  const d=checkedDraft(readFileSync(new URL('../docs/sample.json',import.meta.url)),sample)
  const send=async action=>{
   const {tx,method,model:checked}=await prepare(pub,me,action)
   assert.equal(checked,model)
   const r=await receipt(await issuer.sendTransaction({to:tx.to,value:BigInt(tx.value),data:tx.data}))
   console.log(method,r.transactionHash)
   return r
  }
  const other=async (wallet,fn,args,value=0n)=>receipt(await wallet.sendTransaction({to:address,data:encodeFunctionData({abi,functionName:fn,args}),value}))
  for(const mode of ['open','solo','shared']){
   const draft={...d,open:mode!=='solo'}
   const id=eventId(await send({draft}),'BountyCreated',me)
   const created=await snapshot(pub,id)
   assert(same(me,created.issuer));assert.equal(created.amount,d.value)
   assert.equal(created.title,d.title);assert.equal(created.description,d.description)
   if(mode==='shared')await other(backer,'joinOpenBounty',[id],d.value)
   const before=await read(pub,'pendingWithdrawals',worker.account.address)
   const c=eventId(await other(worker,'createClaim',[id,'Specimen','Local test only','ipfs://'+sample]),'ClaimCreated',worker.account.address)
   assert(same(address,await owner(pub,c)))
   const action={id,claim:c}
   await assert.rejects(prepare(pub,me,{id,claim:c+100n}))
   await send(action)
   if(mode==='shared'){
    assert.equal((await snapshot(pub,id)).vote,c)
    await assert.rejects(prepare(pub,me,action))
    await other(backer,'voteClaim',[id,true])
    await generic('evm_setNextBlockTimestamp',[Number((await snapshot(pub,id)).deadline)+1])
    await generic('evm_mine')
    await send(action)
   }
   const after=await snapshot(pub,id)
   assert.equal(after.won,c);assert.equal(after.amount,0n)
   assert(same(worker.account.address,after.winner));assert(same(me,await owner(pub,c)))
   const credit=(await read(pub,'pendingWithdrawals',worker.account.address))-before
   assert.equal(credit,d.value*(mode==='shared'?2n:1n)*975n/1000n)
   assert.equal(await verify(pub,me),me)
   console.log(mode,'bounty',id.toString(),'claim',c.toString(),'NFT owner',await owner(pub,c),'credit',formatEther(credit),'simulated ETH')
  }
 }
 console.log('PASS.', accounts.length * 3, 'local cases. Nothing broadcast to Base.')
}finally{server.kill()}
