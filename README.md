# Portlight

[Open Portlight](https://dinhkhang199.github.io/portlight-poidh/) · [poidh #1608](https://poidh.xyz/base/bounty/1608) · [Local fork results](docs/proof.txt)

Portlight lets a supported EIP-7702 smart account fund an existing Base draft, review claims and verify where the winning NFT went. Try **Load example** without connecting a wallet. The example is the [public draft from the challenge](https://poidh.xyz/d/bafkreibk5inddzrd6obxrrc4jlih3icpdsoperai7w3a2upak72fhjkgkm). Its 0.004 ETH amount is real if you choose to fund it. Reading it is free.

![Portlight lighthouse and wordmark](docs/share.png)

## What makes this work

The [unchanged poidh V3 deployment](https://base.blockscout.com/address/0x5555fa783936c260f77385b4e153b9725fef1719?tab=contract) checks that the sender equals the transaction origin at creation. [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) lets an upgraded account originate a direct transaction while retaining its delegated code. Portlight supports that narrow path on Base, chain 8453.

| Component | Role |
| --- | --- |
| [MetaMask EIP7702StatelessDeleGator](https://base.blockscout.com/address/0x63c0c19a282a1b52b07dd5a65b58948a07dae32b?tab=contract) | An account already delegated to MetaMask’s stateless implementation can send directly. |
| [AmbireAccount7702](https://base.blockscout.com/address/0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d?tab=contract) | [Ambire’s deployment](https://github.com/AmbireTech/ambire-common/blob/c714536a2f6825f69f153be13924c5f15fcb7900/src/consts/deploy.ts) supports the same issuing address throughout settlement. |
| [Uniswap CaliburEntry](https://base.blockscout.com/address/0x000000005c84f8fd50b21cac312528a64437030e?tab=contract) | [Calibur v1.1.0 on Base](https://github.com/Uniswap/calibur/blob/3f16977e8846256ffce234e99f27d8a47c8e772e/README.md#deployment-addresses) receives the NFT at the delegated address. |
| [V3](https://basescan.org/address/0x5555fa783936c260f77385b4e153b9725fef1719) | Receives ETH directly and records the smart account as issuer. Holds the claim NFT pending resolution. |
| [Claim NFT](https://basescan.org/address/0x27e117cc9a8da363442e7bd0618939e3eeeacf6a) | V3 transfers token ID equal to the accepted claim ID to the issuer. Portlight checks ownerOf against the issuer after settlement. |

## Choose an existing account

Portlight lists [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) browser wallets. Older browsers can use an injected EIP-1193 provider if discovery returns no wallets. Only the provider you choose receives a connection request. A provider can misrepresent its name or domain. Verify which extension opens. You can cancel before sharing an address.

The extension name does not determine compatibility. Portlight reads the exact delegation marker, then checks the SHA-256 of the implementation bytecode against the [three pinned deployments](protocol.js). The app checks again before sending and rejects a changed implementation. A provider must support direct transactions from the account itself, including paying gas on Base. For example, an account that can only send through a bundler cannot create a bounty here.

There is no intermediary wallet, signing server, proxy contract, module or relayer. The user selects an account and confirms each direct transaction with the wallet. The app requests no upgrade, signature delegation, asset allowance or secret. A bundled call through a different transaction origin cannot create a bounty. Ordinary accounts, contract-only Safe accounts and unrecognized delegations are outside this version’s scope. Use a wallet that can send direct transactions from an already upgraded account.

## Walkthrough

[View a screenshot of the live draft review](proof.png)

1. Paste a public poidh draft URL. Review the full brief, open or solo setting, ETH amount and expected winner credit at the current 2.5% protocol fee. Anyone can publish a draft. Its content hash verifies bytes only.
2. Connect on Base. The client checks the account code, delegate, V3 code and collection. Review the simulation and the wallet's recipient, network, value and fee. Funding commits real ETH to public escrow. **Go back** sends nothing.
3. Save the on-chain bounty ID decoded from the creation event. This can differ from the website ID. Under **Manage**, select a recent bounty or enter its contract ID. The newest ten claims are shown. Use **Find claim** for any older contract claim ID. Review the linked NFT, claim text and supporting evidence independently.
4. Without outside contributors the issuer can accept a claim. Once there has been an external contributor, the issuer nominates one claim. Contributors vote through poidh. After the deadline, inspect the bounty again to resolve. A failed vote clears the nomination. A passing vote or direct acceptance makes the winner final.
5. The contract credits the claimant's pending withdrawal and transfers the NFT to the issuer. Inspect the receipt and token link. The app reads current ownership, which can change if the issuer later transfers the token.

## Reproduce

Use Node.js 22.12+ or 24+, npm and Python 3 for the optional local static server.

```sh
npm ci --ignore-scripts
npm test
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open http://127.0.0.1:8080. GitHub Pages serves the committed docs directory. The browser loads a local ES module bundled from src.js and protocol.js. The static demo requires no RPC or wallet for the sample.

### End-to-end verification with simulated ETH

Install [Foundry Anvil](https://getfoundry.sh/anvil/) with Prague support, make the binary available on PATH or set ANVIL_BIN, then run `npm run proof`. If the public RPC cannot serve historical Base state, set BASE_READ_RPC to a trusted archive endpoint. BASE_FORK_BLOCK defaults to 71520637. IDs in a newer fork can differ.

The test starts a loopback-only Anvil fork. It repeats each path for all three implementations. It creates fresh test keys in memory, gives them simulated balances and signs a real EIP-7702 authorization **on that local fork only**. It deploys no replacement code to the protocol. It checks creator identity, draft fields, rejection of a wrong claim and early resolution, escrow, winner credit, final token ownership and retained account code. The [recorded run](docs/proof.txt) used the following local IDs.

| Base implementation | Open bounty / NFT | Solo bounty / NFT | Contributor vote / NFT |
| --- | --- | --- | --- |
| MetaMask | 624 / 5459 | 625 / 5460 | 626 / 5461 |
| Ambire | 627 / 5462 | 628 / 5463 | 629 / 5464 |
| Uniswap Calibur | 630 / 5465 | 631 / 5466 | 632 / 5467 |

Each of the nine NFTs reached the issuing test account. Each single-funder case credited the winner 0.0039 simulated ETH. Each contributor vote credited 0.0078 simulated ETH. The transaction hashes and IDs refer only to this local fork. No live wallet extension was used.

A separate browser exercise used an injected test provider with Calibur code on a local fork. It checked cancellation, creation, confirmation and NFT ownership. A three-provider test checked that canceling sent zero requests, only the selected provider received requests and a wrong network stopped the flow. These tests establish protocol compatibility. Wallet applications can route transactions differently.

## Trust and limits

- The browser verifies a raw CIDv1 SHA-256 hash for Base v1 JSON under 64 KB. The example is bundled byte for byte. Other drafts need a responding public IPFS gateway with CORS support. Gateways can see the CID and request metadata. Album and creator fields are presentation metadata. V3 receives title, description, bounty type and exact value.
- The wallet, its RPC, the origin serving the app and the pinned deployments must be trustworthy. Verify the addresses on an independent explorer. The app rejects unknown code, simulates the proposed call twice and compares calldata before opening the wallet. A simulation cannot guarantee inclusion or freeze chain state. Check wallet activity before retrying any uncertain transaction.
- Claim text is displayed as plain text. Do not sign arbitrary messages linked from claims. A matching NFT does not certify the quality of the underlying evidence. Portlight does not judge claims or initiate transactions automatically.
- This release covers funding and winner selection. Use poidh for contributions, casting contributor votes, cancellation and withdrawals. It has not been independently audited.

## Credits

Built and tested with OpenAI Codex for [@dinhkhang199](https://github.com/dinhkhang199). Independent project. The original code and artwork are MIT licensed. The [sample data](docs/sample.json) comes from the linked poidh draft and the ABI is drawn from the verified V3 interface. Third-party materials remain subject to their own terms. See [dependency notices](docs/THIRD-PARTY.txt).
