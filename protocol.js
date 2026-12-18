import {parseEther,encodeFunctionData,parseEventLogs,getAddress,sha256,hexToBytes,parseAbi,formatEther,toHex} from 'viem'
import abi from './poidh.json' with {type:'json'}
export const address='0x5555fa783936c260f77385b4e153b9725fef1719'
export const delegate='0x63c0c19a282a1b52b07dd5a65b58948a07dae32b'
export const nft='0x27e117cc9a8da363442e7bd0618939e3eeeacf6a'
export const sample='bafkreibk5inddzrd6obxrrc4jlih3icpdsoperai7w3a2upak72fhjkgkm'
export const accounts = Object.freeze([
  ['MetaMask', delegate, '4353bc53e63ffaeeba7293af252a0bcef724a1c0419c5ed63298fa0788067d67'],
  ['Ambire', '0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d', 'fdadb553cb1e210742e748822cf295f7baab01373ddc3ab79c026b9c710f25a4'],
  ['Uniswap Calibur', '0x000000005c84f8fd50b21cac312528a64437030e', '91d278eed4489e727fa971fa851c88cb28a62504d48c0e15b3c9af9df7fbbc74']
].map(([name, address, hash]) => Object.freeze({
  name, address, hash: '0x' + hash, marker: '0xef0100' + address.slice(2)
})))
export const marker = accounts[0].marker
export function identify(code) {
  const model = accounts.find(item => same(item.marker, code))
  need(model, 'Use an existing MetaMask, Ambire or Uniswap Calibur EIP-7702 account on Base. Portlight cannot upgrade wallets.')
  return model
}
export const zero='0x0000000000000000000000000000000000000000'
export const same=(a,b)=>a && b && a.toLowerCase()===b.toLowerCase()
export function need(ok,message){if(!ok)throw new Error(message)}
export function cidFrom(text){
 const raw=text.trim()
 need(/^https:\/\/poidh\.xyz\/d\/bafkrei[a-z2-7]{52}\/?$/.test(raw),'Paste a public https://poidh.xyz/d/ link with a raw CIDv1.')
 return raw.split('/')[4]
}
export function checkedDraft(bytes,cid){
 need(bytes.length<64000,'Draft exceeds 64 KB.')
 const octets=new Uint8Array([1,85,18,32,...hexToBytes(sha256(bytes))])
 const bits=Array.from(octets,n=>n.toString(2).padStart(8,'0')).join('').padEnd(290,'0')
 const b32='abcdefghijklmnopqrstuvwxyz234567'
 need('b'+bits.match(/.{5}/g).map(v=>b32[parseInt(v,2)]).join('')===cid,'The draft did not match its content hash.')
 const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 need(d.type==='poidh-bounty-draft' && d.version===1 && d.chain==='base','Only Base poidh v1 drafts are supported.')
 need(['title','description'].every(k=>typeof d[k]==='string' && d[k].trim() && !/[\u202a-\u202e\u2066-\u2069]/u.test(d[k])) && typeof d.isOpenBounty==='boolean','Missing or ambiguous draft text.')
 need(typeof d.amount==='string' && /^(0|[1-9]\d{0,10})(\.\d{1,18})?$/.test(d.amount),'The ETH amount must be an exact decimal.')
 const value=parseEther(d.amount)
 need(value>=parseEther('0.001'),'Base requires at least 0.001 ETH.')
 return Object.freeze({cid,title:d.title,description:d.description,value,open:d.isOpenBounty})
}
export async function loadDraft(input){
 const cid=cidFrom(input)
 const paths=cid===sample?['./sample.json']:['https://gateway.pinata.cloud/ipfs/'+cid,'https://dweb.link/ipfs/'+cid,'https://ipfs.io/ipfs/'+cid]
 for(const path of paths){
  try{
   const res=await fetch(path,{credentials:'omit',signal:AbortSignal.timeout(8500)})
   if(!res.ok||Number(res.headers.get('content-length'))>64000)continue
   const stream=res.body.getReader(), data=new Uint8Array(64000)
   let size=0
   while(true){
    const {done,value}=await stream.read()
    if(done)break
    if(size+value.length>=data.length){await stream.cancel();throw new Error('oversize')}
    data.set(value,size);size+=value.length
   }
   return checkedDraft(data.slice(0,size),cid)
  }catch(e){if(e.message?.includes('Base')||e.message?.includes('draft text')||e.message?.includes('decimal'))throw e}
 }
 throw new Error('No gateway returned a matching draft. Check the link and try again.')
}
export const read=(client,fn,...args)=>client.readContract({address,abi,functionName:fn,args})
export async function verifyAccount(client, account) {
  need(await client.getChainId() === 8453, 'Switch your wallet to Base mainnet.')
  const model = identify(await client.getCode({address:account}))
  const [app, implementation, collection] = await Promise.all([
    client.getCode({address}), client.getCode({address:model.address}), read(client, 'poidhNft')
  ])
  need(app && sha256(app) === '0x3fb4dc169d3cc6224dbf3b5e5edd04081d25bf2f3b150427b1bba59999843376' && same(collection,nft), 'Unexpected poidh deployment.')
  need(implementation && sha256(implementation) === model.hash, 'Unexpected wallet implementation.')
  return {account:getAddress(account), model}
}
export async function verify(client, account) {
  return (await verifyAccount(client, account)).account
}
export async function snapshot(client,id){
 const [b,shared,vote,tracker]=await Promise.all(['bounties','everHadExternalContributor','bountyCurrentVotingClaim','bountyVotingTracker'].map(key=>read(client,key,id)))
 need(b[0]===id && !same(b[1],zero),'Unknown on-chain bounty.')
 return {id,issuer:b[1],title:b[2],description:b[3],amount:b[4],winner:b[5],won:b[7],shared,vote,deadline:tracker[2],yes:tracker[0],no:tracker[1]}
}
export async function owner(client,id){
 return client.readContract({address:nft,abi:parseAbi(['function ownerOf(uint256) view returns (address)']),functionName:'ownerOf',args:[id]})
}
export async function prepare(client,account,action){
 const {model}=await verifyAccount(client,account)
 let method,args,value=0n,line
 if(action.draft){
  const d=action.draft
  need(d.value>=await read(client,'MIN_BOUNTY_AMOUNT'),'Amount below the current minimum.')
  method=d.open?'createOpenBounty':'createSoloBounty';args=[d.title,d.description];value=d.value
  line='Fund “'+d.title+'” · '+(d.open?'Open':'Solo')
 }else{
  const b=await snapshot(client,action.id)
  need(same(account,b.issuer)&&b.amount>0n && same(b.winner,zero),'Only the issuer can manage this active bounty.')
  const claim=action.claim
  const c=await read(client,'claims',claim)
  need(claim>0n && c[0]===claim && c[2]===action.id && same(c[3],account) && !c[7] && same(await owner(client,claim),address),'That claim is not in this escrow.')
  if(b.vote){
   need(b.vote===claim && (await client.getBlock()).timestamp>=b.deadline,'The current vote is still running or the nomination changed.')
   method='resolveVote';args=[b.id]
  }else{
   method=b.shared?'submitClaimForVote':'acceptClaim';args=[b.id,claim]
  }
  const label=method==='resolveVote'?(b.yes>b.no?'Resolve passing vote':'Resolve failed vote'):b.shared?'Nominate':'Accept permanently'
  line=label+' • bounty #'+b.id+' • claim #'+claim+' “'+c[4]+'” by '+c[1]+' • '+formatEther(b.amount)+' ETH in escrow'
 }
 const data=encodeFunctionData({abi,functionName:method,args})
 const tx={account,to:address,value,data}
 await client.call(tx)
 const gas=await client.estimateGas(tx)
 return {method,line,gas,model,tx:{from:account,to:address,value:toHex(value),data}}
}
export function eventId(receipt,eventName,issuer){
 need(receipt.status==='success','Transaction reverted.')
 const [ev]=parseEventLogs({abi,logs:receipt.logs.filter(log=>same(log.address,address)),eventName})
 need(ev && same(ev.args.issuer,issuer),'Event not found. Check the transaction before retrying.')
 return ev.args.id
}
