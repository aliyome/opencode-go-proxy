# opencode-go-proxy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/aliyome/opencode-go-proxy)

`x-opencode-session` ヘッダーをネイティブ送信しないクライアント（無改造の [`cloudflare-os`](https://github.com/cloudflare/cloudflare-os) など）から **OpenCode Go** を利用するための、軽量な Cloudflare Worker プロキシです。

## 仕組み

1. 受信リクエストのヘッダーから、以下の優先順でセッション ID を抽出します。
   `x-opencode-session` → `x-session-id` → `session-id` → `x-session-affinity` → `x-client-request-id`
2. 抽出した値を `x-opencode-session` ヘッダーにセットします（タイトル生成など `cacheRetention: "none"` のワンショット呼び出しでセッションヘッダーが付かない場合は、`fallback-<UUID>` を自動生成して補完します）。
3. パス先頭の `/openrouter.ai` プレフィックスを自動的に除去してから OpenCode Go へ転送します。これにより、`cloudflare-os`（内部の `@earendil-works/pi-ai`）に一切手を加えず、`anthropic` / `ollama` プロバイダでも `x-session-id` を出力させられます。
4. `Authorization` / `x-api-key` ヘッダーおよび SSE ストリーミングレスポンスはそのまま透過します。

## デプロイ方法

### 方法 1: ボタンからワンクリックデプロイ

ページ上部の **Deploy to Cloudflare** ボタンからそのまま自分の Cloudflare アカウントへデプロイできます。

### 方法 2: Wrangler CLI でデプロイ

```bash
npm install
npx wrangler login
npm run deploy
```

デプロイ後、ヘルスチェックで疎通確認できます。

```bash
curl https://<your-worker>.workers.dev/healthz
# {"ok":true}
```

## `cloudflare-os` 側の設定

`cloudflare-os` のモデル追加画面（`CF_AI_GATEWAY` を使わない direct モード）で、OpenCode Go の API キーとあわせて、プロバイダごとに以下の **API URL** を指定します。

| `cloudflare-os` のプロバイダ | API URL |
| --- | --- |
| `openai`（`/v1/responses`） | `https://<your-worker>.workers.dev/v1` |
| `ollama`（`/v1/chat/completions`） | `https://<your-worker>.workers.dev/openrouter.ai/v1` |
| `anthropic`（`/v1/messages`） | `https://<your-worker>.workers.dev/openrouter.ai` |

> **注意:** `cloudflare-os` 本番と同一の Cloudflare ゾーン（同じドメイン配下）にこのプロキシを配置すると、Workers 同士の `fetch` ルーティング制限に引っかかる場合があります。プロキシは `*.workers.dev` のままにするか、別ドメインを割り当てて利用してください。

## 任意のアクセス制御（`PROXY_SECRET`）

この Worker 自体は OpenCode Go の API キーを保持せず、クライアントから渡された `Authorization` / `x-api-key` をそのまま転送します。念のため第三者からのアクセス自体を遮断したい場合は、共有シークレットを設定できます。

```bash
npx wrangler secret put PROXY_SECRET
```

設定後、`cloudflare-os` のカスタムヘッダー（Extra Headers）に同じ値を追加してください。

```text
x-proxy-secret: <設定したシークレット>
```

Worker 側で `x-proxy-secret` を検証し、上流（OpenCode Go）へ転送する前に削除します。

## 環境変数

| 変数名 | デフォルト値 | 説明 |
| --- | --- | --- |
| `UPSTREAM_URL` | `https://opencode.ai/inference/go/openai` | 転送先の OpenCode Go ベース URL（`wrangler.jsonc` で変更可能） |
| `PROXY_SECRET` | *(未設定)* | 設定時のみ `x-proxy-secret` ヘッダーと照合して認証する Worker Secret |

## ライセンス

MIT
