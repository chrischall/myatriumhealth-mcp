# Changelog

## [1.9.3](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.9.2...v1.9.3) (2026-12-31)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils to 3.17.2 and fetchproxy to 3.10.1 ([#188](https://github.com/chrischall/myatriumhealth-mcp/issues/188)) ([ff564f9](https://github.com/chrischall/myatriumhealth-mcp/commit/ff564f9290c82965e8962926e8c7ae19be78e640))
* **deps:** bump @fetchproxy/server from 3.9.0 to 3.10.0 in the production-dependencies group ([#186](https://github.com/chrischall/myatriumhealth-mcp/issues/186)) ([091a9c6](https://github.com/chrischall/myatriumhealth-mcp/commit/091a9c60856425521bb1ba15b339498a132dcc63))

## [1.9.2](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.9.1...v1.9.2) (2026-12-23)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils to 3.17.1 ([#182](https://github.com/chrischall/myatriumhealth-mcp/issues/182)) ([8c0d67e](https://github.com/chrischall/myatriumhealth-mcp/commit/8c0d67e194389b38aecf83051c933cab02724d1d))
* **deps:** bump the MCP SDK to 2.6.0 ([#184](https://github.com/chrischall/myatriumhealth-mcp/issues/184)) ([f636197](https://github.com/chrischall/myatriumhealth-mcp/commit/f6361973ff472de3f6f6c356cc48b9ef00062d31))

## [1.9.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.9.0...v1.9.1) (2026-12-21)


### Bug Fixes

* **client:** pace requests and back off on rate limits ([#180](https://github.com/chrischall/myatriumhealth-mcp/issues/180)) ([d92a88d](https://github.com/chrischall/myatriumhealth-mcp/commit/d92a88d6f8b5066d2f13ec093915d2847135ba2f))

## [1.9.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.8.2...v1.9.0) (2026-12-18)


### Features

* **visits:** list upcoming visits for a date range ([#178](https://github.com/chrischall/myatriumhealth-mcp/issues/178)) ([2cb9ad5](https://github.com/chrischall/myatriumhealth-mcp/commit/2cb9ad5581078e1d4692f2886138cc75d65b652b))

## [1.8.2](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.8.1...v1.8.2) (2026-12-16)


### Bug Fixes

* **auth:** treat a redirect to the login page as an expired session (thanks @vikaskoppineedi) ([#176](https://github.com/chrischall/myatriumhealth-mcp/issues/176)) ([2447717](https://github.com/chrischall/myatriumhealth-mcp/commit/244771797361abf94e59235a77212e2c1cd8005e))

## [1.8.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.8.0...v1.8.1) (2026-12-15)


### Bug Fixes

* **deps:** bump css-what from 6.2.2 to 8.1.0 in the security group across 1 directory ([#171](https://github.com/chrischall/myatriumhealth-mcp/issues/171)) ([a203f6a](https://github.com/chrischall/myatriumhealth-mcp/commit/a203f6a5baa48a12815324edd3537f279ac2291b))
* **deps:** read PDFs with unpdf 3 and update mcp-utils to 3.14.0 ([#174](https://github.com/chrischall/myatriumhealth-mcp/issues/174)) ([f8f16bd](https://github.com/chrischall/myatriumhealth-mcp/commit/f8f16bd6f401a8c10fb7d1e2a41594956be0434f))
* **deps:** update the MCP SDK to 2.5.0 and refresh in-range dependencies ([#173](https://github.com/chrischall/myatriumhealth-mcp/issues/173)) ([b3ddbc2](https://github.com/chrischall/myatriumhealth-mcp/commit/b3ddbc20ac49e11c0fedf6c7a39d209d6b1087f8))
* **messages:** do not send a message whose call was cancelled ([#175](https://github.com/chrischall/myatriumhealth-mcp/issues/175)) ([ef10c98](https://github.com/chrischall/myatriumhealth-mcp/commit/ef10c98226a0561b81d4e7430d4ec8823d17de13))

## [1.8.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.7.0...v1.8.0) (2026-12-15)


### Features

* **messages:** start a new conversation with "Ask a medical question" (thanks @vikaskoppineedi) ([#169](https://github.com/chrischall/myatriumhealth-mcp/issues/169)) ([4f40877](https://github.com/chrischall/myatriumhealth-mcp/commit/4f40877b99f573aa4d49b8857dcf77aaf933f547))


### Bug Fixes

* adopt mcp-utils 3.13 shared kit (brief view, mint hints, bridge port) ([#165](https://github.com/chrischall/myatriumhealth-mcp/issues/165)) ([3e62ef6](https://github.com/chrischall/myatriumhealth-mcp/commit/3e62ef6642e461aa9a3019ec39f8a656b38d44ea))
* **auth:** drop a stale cookie jar when the login page redirects (thanks @vikaskoppineedi) ([#168](https://github.com/chrischall/myatriumhealth-mcp/issues/168)) ([1355b02](https://github.com/chrischall/myatriumhealth-mcp/commit/1355b020025cbcdd20e8c7c33b0c256d265f12ed))
* **deps:** bump the production-dependencies group with 3 updates ([#166](https://github.com/chrischall/myatriumhealth-mcp/issues/166)) ([745d294](https://github.com/chrischall/myatriumhealth-mcp/commit/745d2941b7415332c4f3f681b89e5bf85b770579))
* **deps:** bump unpdf from 2.2.2 to 2.2.3 in the production-dependencies group ([#164](https://github.com/chrischall/myatriumhealth-mcp/issues/164)) ([ac778a9](https://github.com/chrischall/myatriumhealth-mcp/commit/ac778a95ba56806ba95f8e5fb910a6cf651ff6ca))
* **results:** return lab component values as plain text, not Epic HTML ([#157](https://github.com/chrischall/myatriumhealth-mcp/issues/157)) ([db30f0d](https://github.com/chrischall/myatriumhealth-mcp/commit/db30f0d49cbe0c5099fd558fbaf3bfb8a6bd1193))

## [1.7.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.6.0...v1.7.0) (2026-11-27)


### Features

* **results:** add mah_get_test_result to open a single result ([#154](https://github.com/chrischall/myatriumhealth-mcp/issues/154)) ([#155](https://github.com/chrischall/myatriumhealth-mcp/issues/155)) ([a51f43a](https://github.com/chrischall/myatriumhealth-mcp/commit/a51f43a10c8a952816f744a292a9f8e43a0f23ad))

## [1.6.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.5.1...v1.6.0) (2026-11-23)


### Features

* **messages:** read conversations, inline images, attachments and portal documents ([#149](https://github.com/chrischall/myatriumhealth-mcp/issues/149)) ([a715cd0](https://github.com/chrischall/myatriumhealth-mcp/commit/a715cd04eca643bb44e41b4969d8dde92e7e208f))


### Bug Fixes

* **deps:** bump the production-dependencies group with 2 updates ([#148](https://github.com/chrischall/myatriumhealth-mcp/issues/148)) ([a2c69e4](https://github.com/chrischall/myatriumhealth-mcp/commit/a2c69e4c32867f81a6cef78fde43af5cd826052f))
* **deps:** bump the production-dependencies group with 3 updates ([#146](https://github.com/chrischall/myatriumhealth-mcp/issues/146)) ([390d302](https://github.com/chrischall/myatriumhealth-mcp/commit/390d30205ac700590556eb230ad7dbc6e9fbc4b9))
* **documents:** say that opening an unread letter marks it viewed ([#151](https://github.com/chrischall/myatriumhealth-mcp/issues/151)) ([1cf4476](https://github.com/chrischall/myatriumhealth-mcp/commit/1cf447634458122506bb6896259c667609422be1))
* **messages:** judge markRead's "already read" on the whole conversation ([#152](https://github.com/chrischall/myatriumhealth-mcp/issues/152)) ([6d98a7f](https://github.com/chrischall/myatriumhealth-mcp/commit/6d98a7f18403d4e8a392f1857d81fce97dcebd0b))

## [1.5.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.5.0...v1.5.1) (2026-11-07)


### Bug Fixes

* **deps:** upgrade @chrischall/mcp-utils to 3.7.2 so uploads carry only the file's bytes ([#143](https://github.com/chrischall/myatriumhealth-mcp/issues/143)) ([dfb876a](https://github.com/chrischall/myatriumhealth-mcp/commit/dfb876ab247fecbb09e8f62f2ba56bf613a1f049))

## [1.5.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.4.1...v1.5.0) (2026-11-06)


### Features

* **messages:** attach files from hosted sessions through upload slots ([#141](https://github.com/chrischall/myatriumhealth-mcp/issues/141)) ([e2520dd](https://github.com/chrischall/myatriumhealth-mcp/commit/e2520dd209d853b95251e7db2e31c23b0d1f2131))


### Bug Fixes

* **deps:** bump the production-dependencies group with 2 updates ([#139](https://github.com/chrischall/myatriumhealth-mcp/issues/139)) ([f8bcf1f](https://github.com/chrischall/myatriumhealth-mcp/commit/f8bcf1fb185cd93d012dac8c311613b9ec9b01f9))

## [1.4.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.4.0...v1.4.1) (2026-11-04)


### Bug Fixes

* **brief:** align the brief view with the fleet contract ([#135](https://github.com/chrischall/myatriumhealth-mcp/issues/135)) ([2a22a85](https://github.com/chrischall/myatriumhealth-mcp/commit/2a22a85e27f4c102c448f9cf9fcd6802c83134fc))

## [1.4.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.8...v1.4.0) (2026-11-04)


### Features

* context-group hints ([#132](https://github.com/chrischall/myatriumhealth-mcp/issues/132)) ([c91912a](https://github.com/chrischall/myatriumhealth-mcp/commit/c91912a16a79e9387fbb35b9cee9ca5ba76ce2c6))


### Bug Fixes

* **brief:** name the patient a brief answer was read as ([#134](https://github.com/chrischall/myatriumhealth-mcp/issues/134)) ([f8424f5](https://github.com/chrischall/myatriumhealth-mcp/commit/f8424f5983f41b7407faed075c084d5471828fd5))
* **deps:** bump the production-dependencies group with 3 updates ([#128](https://github.com/chrischall/myatriumhealth-mcp/issues/128)) ([9d9cfdd](https://github.com/chrischall/myatriumhealth-mcp/commit/9d9cfdd812b1c2d66b472e4f8f0ffd3e4d406479))
* **deps:** bump the production-dependencies group with 4 updates ([#131](https://github.com/chrischall/myatriumhealth-mcp/issues/131)) ([c822f00](https://github.com/chrischall/myatriumhealth-mcp/commit/c822f009b4d7858aed353fcaa1f4d5fe5378358c))

## [1.3.8](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.7...v1.3.8) (2026-10-20)


### Bug Fixes

* **auth:** redact JSON-escaped passwords and credential shapes from login errors ([#125](https://github.com/chrischall/myatriumhealth-mcp/issues/125)) ([85bf6cd](https://github.com/chrischall/myatriumhealth-mcp/commit/85bf6cd5eb6977453d53da7c3fd6d7308b8a89f0))
* **deps:** bump vite from 8.3.2 to 8.3.4 in the security group across 1 directory ([#126](https://github.com/chrischall/myatriumhealth-mcp/issues/126)) ([84a7847](https://github.com/chrischall/myatriumhealth-mcp/commit/84a784732672e5c7c06aa4558bdc3a9e5d9d691e))


### Documentation

* **mint:** add a note to the medications sample prompt ([#124](https://github.com/chrischall/myatriumhealth-mcp/issues/124)) ([28e98ef](https://github.com/chrischall/myatriumhealth-mcp/commit/28e98ef4dd589b5c4bed6252882f52d13c5b1c6b))
* **mint:** add a summary for the public catalog ([#123](https://github.com/chrischall/myatriumhealth-mcp/issues/123)) ([0930431](https://github.com/chrischall/myatriumhealth-mcp/commit/09304311a22567228c643c45582055d583fe39ca))
* **mint:** add sample prompts for the public catalog ([#120](https://github.com/chrischall/myatriumhealth-mcp/issues/120)) ([ea06080](https://github.com/chrischall/myatriumhealth-mcp/commit/ea06080ab33f531e7bbd93aa8c9f5157b13eea09))

## [1.3.7](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.6...v1.3.7) (2026-10-15)


### Bug Fixes

* **deps:** bump the production-dependencies group with 5 updates ([#116](https://github.com/chrischall/myatriumhealth-mcp/issues/116)) ([1d57262](https://github.com/chrischall/myatriumhealth-mcp/commit/1d57262bc541148c01d15a57f7f9df03c6909712))

## [1.3.6](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.5...v1.3.6) (2026-10-09)


### Bug Fixes

* annotate tools truthfully and sync manifests with the served tools ([#113](https://github.com/chrischall/myatriumhealth-mcp/issues/113)) ([a7dc818](https://github.com/chrischall/myatriumhealth-mcp/commit/a7dc81822e2474751f11cdbde9f20578d1aaef8b))
* declare the plugin MCP config under the mcpServers key Claude Code reads ([#114](https://github.com/chrischall/myatriumhealth-mcp/issues/114)) ([82b26d1](https://github.com/chrischall/myatriumhealth-mcp/commit/82b26d1a05b2a5fce198608a297c95be9cd15dda))
* **deps:** bump dotenv from 18.0.4 to 18.0.5 in the production-dependencies group ([#106](https://github.com/chrischall/myatriumhealth-mcp/issues/106)) ([418b7f3](https://github.com/chrischall/myatriumhealth-mcp/commit/418b7f3e298bca8275725f53a20e7c04a2ca9a08))
* **deps:** bump source-map-js from 1.2.1 to 1.2.2 in the security group across 1 directory ([#112](https://github.com/chrischall/myatriumhealth-mcp/issues/112)) ([d270e9d](https://github.com/chrischall/myatriumhealth-mcp/commit/d270e9dce5f3c5c168e26db81e19a6d3f7ca8ddb))
* **deps:** update @chrischall/mcp-utils to 3.0.0 ([#111](https://github.com/chrischall/myatriumhealth-mcp/issues/111)) ([fa50721](https://github.com/chrischall/myatriumhealth-mcp/commit/fa5072183d124e268230782ace216ca92fd0d19c))
* resolve low-severity audit findings ([#108](https://github.com/chrischall/myatriumhealth-mcp/issues/108)) ([5e9d7d2](https://github.com/chrischall/myatriumhealth-mcp/commit/5e9d7d22e106fba0e5b5da67881d103173d90d47))

## [1.3.5](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.4...v1.3.5) (2026-10-07)


### Bug Fixes

* **deps:** retry while the browser bridge awaits approval and honour MCP_CONFIRM_ELICITATION=off ([#101](https://github.com/chrischall/myatriumhealth-mcp/issues/101)) ([e98e67f](https://github.com/chrischall/myatriumhealth-mcp/commit/e98e67feaf245843c8543a34754e4f462cb3db81))


### Documentation

* document MCP_CONFIRM_ELICITATION ([#103](https://github.com/chrischall/myatriumhealth-mcp/issues/103)) ([8cf68a9](https://github.com/chrischall/myatriumhealth-mcp/commit/8cf68a9800afc6fd38abacecb393e0b3bc05d02c))

## [1.3.4](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.3...v1.3.4) (2026-10-05)


### Bug Fixes

* **deps:** require @chrischall/mcp-utils 2.14.0 and MCP SDK 2.3.0 ([#99](https://github.com/chrischall/myatriumhealth-mcp/issues/99)) ([64707ac](https://github.com/chrischall/myatriumhealth-mcp/commit/64707ace02b70107a3da16ee08d681769a488eae))

## [1.3.3](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.2...v1.3.3) (2026-10-03)


### Bug Fixes

* **auth:** report a CDN/WAF block on sign-in as edge_blocked, not a signed-in session ([#97](https://github.com/chrischall/myatriumhealth-mcp/issues/97)) ([69fdac7](https://github.com/chrischall/myatriumhealth-mcp/commit/69fdac780a7e3ddf3d58ea3bb88fc3835c934169))
* **deps:** bump @chrischall/mcp-utils to 2.12.0 ([#96](https://github.com/chrischall/myatriumhealth-mcp/issues/96)) ([6a03826](https://github.com/chrischall/myatriumhealth-mcp/commit/6a038264cdb96e50a6c48a021f11fe703483dd61))
* **deps:** bump @chrischall/mcp-utils to 2.13.0 ([#98](https://github.com/chrischall/myatriumhealth-mcp/issues/98)) ([0fdceb8](https://github.com/chrischall/myatriumhealth-mcp/commit/0fdceb89324e27de3878a3804869ba522f213fdc))
* **deps:** bump dotenv from 18.0.2 to 18.0.4 in the production-dependencies group ([#91](https://github.com/chrischall/myatriumhealth-mcp/issues/91)) ([060035e](https://github.com/chrischall/myatriumhealth-mcp/commit/060035ea966aaec119a9cfb25c7bcf634c503705))
* keep credentials and report edge_blocked on CDN/WAF blocks (mcp-utils 2.10.0) ([#94](https://github.com/chrischall/myatriumhealth-mcp/issues/94)) ([a964cd7](https://github.com/chrischall/myatriumhealth-mcp/commit/a964cd7f300f543102147fc17642906f7b24c17c))
* keep write approvals valid across a hosted restart (mcp-utils 2.11.0) ([#95](https://github.com/chrischall/myatriumhealth-mcp/issues/95)) ([6746671](https://github.com/chrischall/myatriumhealth-mcp/commit/67466712383b8ed0d0d8f848c7187424af29996d))
* report CDN/WAF blocks as edge_blocked, not a rejected credential (mcp-utils 2.9.0) ([#93](https://github.com/chrischall/myatriumhealth-mcp/issues/93)) ([4a3e4fd](https://github.com/chrischall/myatriumhealth-mcp/commit/4a3e4fd558b074eae81de19721189d16fcad13b2))

## [1.3.2](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.1...v1.3.2) (2026-09-27)


### Bug Fixes

* **deps:** move to [@fetchproxy](https://github.com/fetchproxy) 3.4 for ContextMint Bridge errors, capability subsets and managed pins ([#86](https://github.com/chrischall/myatriumhealth-mcp/issues/86)) ([81ce034](https://github.com/chrischall/myatriumhealth-mcp/commit/81ce03474e77979ffd4a9d7297e2174416e6a1b7))
* **deps:** move to @chrischall/mcp-utils 2.8 and [@fetchproxy](https://github.com/fetchproxy) 3.4.1 for clearer browser-bridge errors ([#88](https://github.com/chrischall/myatriumhealth-mcp/issues/88)) ([7ba99bb](https://github.com/chrischall/myatriumhealth-mcp/commit/7ba99bb7008f3a90ae29178a915fb8fe74e6edbd))

## [1.3.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.3.0...v1.3.1) (2026-09-24)


### Bug Fixes

* **deps:** bump dotenv from 18.0.1 to 18.0.2 in the production-dependencies group ([#83](https://github.com/chrischall/myatriumhealth-mcp/issues/83)) ([5d2eb17](https://github.com/chrischall/myatriumhealth-mcp/commit/5d2eb17f44c38ddef55d0f04fa78836f89ee93bf))
* **privacy:** withhold health records when a compact projection no longer matches the portal ([#85](https://github.com/chrischall/myatriumhealth-mcp/issues/85)) ([f2fecc5](https://github.com/chrischall/myatriumhealth-mcp/commit/f2fecc574fdbed0c422831c80db3a11550cba63f))

## [1.3.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.2.2...v1.3.0) (2026-09-24)


### Features

* **reply:** confirm replies with a prompt where the client supports one ([#79](https://github.com/chrischall/myatriumhealth-mcp/issues/79)) ([ecc5407](https://github.com/chrischall/myatriumhealth-mcp/commit/ecc5407fd68370fb8763a42556197f5fc694c001))


### Bug Fixes

* **deps:** bump dotenv from 17.4.2 to 18.0.1 ([#77](https://github.com/chrischall/myatriumhealth-mcp/issues/77)) ([720d560](https://github.com/chrischall/myatriumhealth-mcp/commit/720d5602d6d805afd547ab4b6c055195121a79ab))


### Documentation

* describe MAH_READ_ONLY against the new confirmation, not confirm: true ([#81](https://github.com/chrischall/myatriumhealth-mcp/issues/81)) ([a9a54dd](https://github.com/chrischall/myatriumhealth-mcp/commit/a9a54dd4801656068c39ae77c3b665e132ab9fb9))

## [1.2.2](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.2.1...v1.2.2) (2026-09-23)


### Bug Fixes

* close patient-switch races, stop bridge tab switching, and gate replies on a preview token ([#71](https://github.com/chrischall/myatriumhealth-mcp/issues/71)) ([5da6129](https://github.com/chrischall/myatriumhealth-mcp/commit/5da6129de8caf760a1cbbdf542e2e963e708b3df))
* **reply:** make a mah_reply_message confirmationToken good for one send ([#74](https://github.com/chrischall/myatriumhealth-mcp/issues/74)) ([40198c8](https://github.com/chrischall/myatriumhealth-mcp/commit/40198c8ecd1b9235b5d43fac9a1f61108b93d295))

## [1.2.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.2.0...v1.2.1) (2026-09-23)


### Bug Fixes

* **deps:** require zod ^4.6.5 to match @chrischall/mcp-utils 2.4.0 ([#70](https://github.com/chrischall/myatriumhealth-mcp/issues/70)) ([9986dbb](https://github.com/chrischall/myatriumhealth-mcp/commit/9986dbb1a8f6b51cfbc86fe524cf7b100bca60bc))
* **deps:** upgrade @chrischall/mcp-utils to 2.4.0 and @fetchproxy/* to 3.2.0 ([#68](https://github.com/chrischall/myatriumhealth-mcp/issues/68)) ([4c7f48c](https://github.com/chrischall/myatriumhealth-mcp/commit/4c7f48cdda38ee5bf3ab1172f83897cf2ad1f00d))

## [1.2.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.1.1...v1.2.0) (2026-09-21)


### Features

* **messages:** reply to Message Center conversations ([#65](https://github.com/chrischall/myatriumhealth-mcp/issues/65)) ([6367a8f](https://github.com/chrischall/myatriumhealth-mcp/commit/6367a8ff92c985dbb22bfaf688c74386c7f0b277))

## [1.1.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.1.0...v1.1.1) (2026-09-21)


### Bug Fixes

* **tools:** say which writes are destructive ([#63](https://github.com/chrischall/myatriumhealth-mcp/issues/63)) ([ba17ac3](https://github.com/chrischall/myatriumhealth-mcp/commit/ba17ac313c567e46cdea020ac784ca949c04ed01))

## [1.1.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v1.0.0...v1.1.0) (2026-09-19)


### Features

* **deps:** take mcp-utils 1.0.0, fixing server/discover ([#61](https://github.com/chrischall/myatriumhealth-mcp/issues/61)) ([adc1ef7](https://github.com/chrischall/myatriumhealth-mcp/commit/adc1ef7b7534faeea9122283dba21ef2b67b83c4))

## [1.0.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.4.4...v1.0.0) (2026-09-19)


### ⚠ BREAKING CHANGES

* **mcp:** migrate server to SDK v2 ([#57](https://github.com/chrischall/myatriumhealth-mcp/issues/57))

### Features

* **mcp:** migrate server to SDK v2 ([#57](https://github.com/chrischall/myatriumhealth-mcp/issues/57)) ([c3fd486](https://github.com/chrischall/myatriumhealth-mcp/commit/c3fd486226660cb25846167868b10e4cc783ca5b))

## [0.4.4](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.4.3...v0.4.4) (2026-09-15)


### Bug Fixes

* **deps:** @fetchproxy/server 3.0.1 — capped peer frames, logged load drops, atomic identity writes ([#52](https://github.com/chrischall/myatriumhealth-mcp/issues/52)) ([b9a3def](https://github.com/chrischall/myatriumhealth-mcp/commit/b9a3def7d5ff055cde7ae4513450a3ea916f6069))

## [0.4.3](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.4.2...v0.4.3) (2026-09-14)


### Bug Fixes

* **deps:** @fetchproxy/server 2.11.3, so the hosted extension pin persists ([#49](https://github.com/chrischall/myatriumhealth-mcp/issues/49)) ([21fcd43](https://github.com/chrischall/myatriumhealth-mcp/commit/21fcd43be6d49e84109d1318d5ac225c33ab1602))
* **deps:** @fetchproxy/server 3.0.0 — protocol v4 (forward secrecy, AAD over the frame) ([#51](https://github.com/chrischall/myatriumhealth-mcp/issues/51)) ([7877ff0](https://github.com/chrischall/myatriumhealth-mcp/commit/7877ff0f03611b84bef05a74cc9659424a5a2dca))

## [0.4.2](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.4.1...v0.4.2) (2026-09-10)


### Bug Fixes

* **deps:** @fetchproxy/server 2.10.0 and @chrischall/mcp-utils 0.26.1 ([#46](https://github.com/chrischall/myatriumhealth-mcp/issues/46)) ([f06ee47](https://github.com/chrischall/myatriumhealth-mcp/commit/f06ee47fdc22bf44bdfe2c08643d2c409db3cc3f))
* **deps:** declare the peer floors mcp-utils 0.26.1 requires ([#48](https://github.com/chrischall/myatriumhealth-mcp/issues/48)) ([e27899c](https://github.com/chrischall/myatriumhealth-mcp/commit/e27899c6697bba3cd80ab3ff4b0bddfb9ef71d17))

## [0.4.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.4.0...v0.4.1) (2026-09-10)


### Bug Fixes

* **manifest:** the healthcheck stopped being bridge-specific two releases ago ([#44](https://github.com/chrischall/myatriumhealth-mcp/issues/44)) ([065b3cc](https://github.com/chrischall/myatriumhealth-mcp/commit/065b3cc3b036926c4d12e0f8a1a95ae5ad9eabd9))

## [0.4.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.3.0...v0.4.0) (2026-09-10)


### Features

* **deps:** mcp-utils 0.26.0, and name the remedy tools instead of deriving them ([#43](https://github.com/chrischall/myatriumhealth-mcp/issues/43)) ([5c056f8](https://github.com/chrischall/myatriumhealth-mcp/commit/5c056f8e8e3ffc0a264b72de10d51744020cdd1d))
* one healthcheck, and a tool surface that does not follow the environment ([#39](https://github.com/chrischall/myatriumhealth-mcp/issues/39)) ([fa4cb4a](https://github.com/chrischall/myatriumhealth-mcp/commit/fa4cb4abfac7d905a39eb35e42fe56739f52573e))


### Bug Fixes

* **deps:** bump node-html-parser from 9.0.3 to 9.0.4 in the production-dependencies group ([#37](https://github.com/chrischall/myatriumhealth-mcp/issues/37)) ([d0201a2](https://github.com/chrischall/myatriumhealth-mcp/commit/d0201a25790fc933e7978e66471a40eb4c99490f))
* **healthcheck:** report a refused credential over a pending code, from one shared ladder ([#42](https://github.com/chrischall/myatriumhealth-mcp/issues/42)) ([bfd2718](https://github.com/chrischall/myatriumhealth-mcp/commit/bfd2718c6fedba5c3477261d4e50f99a5e36d801))
* **healthcheck:** report the hop that actually broke, not that the fetch resolved ([#40](https://github.com/chrischall/myatriumhealth-mcp/issues/40)) ([dd9dfc1](https://github.com/chrischall/myatriumhealth-mcp/commit/dd9dfc16e9da0baab2c65884a1cd3c0810631ae1))

## [0.3.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.2.0...v0.3.0) (2026-09-04)


### Features

* one response rung for every reader — `view` replaces `compact` ([#27](https://github.com/chrischall/myatriumhealth-mcp/issues/27)) ([7062b34](https://github.com/chrischall/myatriumhealth-mcp/commit/7062b3443238e6334eae64f950f5608a93186f3d))
* read a proxy patient's chart, not just the account holder's ([#23](https://github.com/chrischall/myatriumhealth-mcp/issues/23)) ([0d9227f](https://github.com/chrischall/myatriumhealth-mcp/commit/0d9227fe7ad9d0e821ff3e3f3609be18637c549a))
* **tools:** compact by default — strip media URLs, and minify every response ([#21](https://github.com/chrischall/myatriumhealth-mcp/issues/21)) ([3f3284a](https://github.com/chrischall/myatriumhealth-mcp/commit/3f3284a6115bbbd7f34356bbf387bd3a712d1910))


### Bug Fixes

* **deps:** mcp-utils 0.23.1, so compact strips camelCase media keys ([#29](https://github.com/chrischall/myatriumhealth-mcp/issues/29)) ([f488292](https://github.com/chrischall/myatriumhealth-mcp/commit/f4882928412fb324336e6658dd361646c5e5ef49))
* read a .env, so configured credentials actually select bridge-less mode ([#25](https://github.com/chrischall/myatriumhealth-mcp/issues/25)) ([b8311ad](https://github.com/chrischall/myatriumhealth-mcp/commit/b8311ad39f77a7b82a1067de032bf86b0e98a5c5))
* **tools:** actually minify, and pick up @chrischall/mcp-utils 0.23.2 ([#31](https://github.com/chrischall/myatriumhealth-mcp/issues/31)) ([1a6bb46](https://github.com/chrischall/myatriumhealth-mcp/commit/1a6bb4670caab61b18cc6c592c6f06de14808114))
* use the library's string-aware walk to read the patient switcher ([#30](https://github.com/chrischall/myatriumhealth-mcp/issues/30)) ([759405e](https://github.com/chrischall/myatriumhealth-mcp/commit/759405ebe3d4b86b64ab7a1c1cea0530560c2779))


### Documentation

* an idle session is what was measured, not a lifetime ([#20](https://github.com/chrischall/myatriumhealth-mcp/issues/20)) ([5f1fd18](https://github.com/chrischall/myatriumhealth-mcp/commit/5f1fd18dac13f0e22031e5a5d8c2b09e3d90ca53))
* put a measured ceiling on the MyChart session lifetime ([#18](https://github.com/chrischall/myatriumhealth-mcp/issues/18)) ([3b07501](https://github.com/chrischall/myatriumhealth-mcp/commit/3b0750159149031518d3620ad5317549e3074908))

## [0.2.0](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.1.1...v0.2.0) (2026-09-04)


### Features

* collect credentials per connector user, with the MFA flow inline ([#15](https://github.com/chrischall/myatriumhealth-mcp/issues/15)) ([4e5c034](https://github.com/chrischall/myatriumhealth-mcp/commit/4e5c03457c2c96775d6d3073e4e0f2284861419c))


### Bug Fixes

* persist the jar when a challenge is raised, so a code survives a restart ([#14](https://github.com/chrischall/myatriumhealth-mcp/issues/14)) ([a75bb64](https://github.com/chrischall/myatriumhealth-mcp/commit/a75bb642236b4c20b4a470f9c6be6cf8f018ce73))

## [0.1.1](https://github.com/chrischall/myatriumhealth-mcp/compare/v0.1.0...v0.1.1) (2026-09-04)


### Bug Fixes

* mint.yaml described the bridge-only server that no longer exists ([#12](https://github.com/chrischall/myatriumhealth-mcp/issues/12)) ([1230ede](https://github.com/chrischall/myatriumhealth-mcp/commit/1230ede02359f2876a18ad194a879f3ee6c286ca))

## 0.1.0 (2026-09-03)


### Features

* bridge-less sign-in with human-in-the-loop verification ([#8](https://github.com/chrischall/myatriumhealth-mcp/issues/8)) ([5142f03](https://github.com/chrischall/myatriumhealth-mcp/commit/5142f032661ecc7e55d5d7b81444b68b8682a18c))
* MyAtriumHealth (Epic MyChart) records via the browser bridge ([561b791](https://github.com/chrischall/myatriumhealth-mcp/commit/561b791d95b92b97ebad569f9cf8b74dfef8f209))
* read care team providers and billing accounts ([#4](https://github.com/chrischall/myatriumhealth-mcp/issues/4)) ([05c5372](https://github.com/chrischall/myatriumhealth-mcp/commit/05c537260f8d2911e270b9c90d7f58936d35e68e))
* read Message Center conversations and insurance coverages ([#1](https://github.com/chrischall/myatriumhealth-mcp/issues/1)) ([dab96fb](https://github.com/chrischall/myatriumhealth-mcp/commit/dab96fb00713bb68194cb203c2c7208518847f72))


### Bug Fixes

* persist rotated cookies, clear a stale challenge flag, stop promising a skip ([#10](https://github.com/chrischall/myatriumhealth-mcp/issues/10)) ([7caaa68](https://github.com/chrischall/myatriumhealth-mcp/commit/7caaa6813d87e4e3a645b368829ea267a883056d))
* recognise a verification challenge as needing sign-in ([#6](https://github.com/chrischall/myatriumhealth-mcp/issues/6)) ([0b222c9](https://github.com/chrischall/myatriumhealth-mcp/commit/0b222c901f5f7055e31cced410e5fac1d5b79e32))
* report message participants, and guard shell helpers on empty tokens ([#5](https://github.com/chrischall/myatriumhealth-mcp/issues/5)) ([555aba2](https://github.com/chrischall/myatriumhealth-mcp/commit/555aba205fa1e133402a1cf1997c22114b924d34))
