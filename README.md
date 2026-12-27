# 歴史的「辞世の句・名言」メーカー

今日の失敗や悩み（例：「寝坊した」「ダイエットに失敗した」）を入れると、戦国武将や幕末の志士が言いそうな、重々しい名言や辞世の句に変えて見せる Web アプリです。
講座の課題「自分の趣味で、利便性よりも面白さ重視」で作ります。

> 出てくる言葉は、実在の人物の発言ではない創作（パロディ）です。

## ドキュメント

- [要件定義書](docs/requirements.md)
- [設計書](docs/design.md)
- [テスト結果レポート](docs/test-report.md)
- [操作マニュアル](docs/manual.md)（画像つき）

## 開発の進め方

- テスト駆動開発（失敗するテストを先に書き、通るコードを書き、整える）
- 変更はすべて PR で出し、コードレビューの指摘がなくなるまで直してからマージする

## 動かし方

Node.js 24 が必要です。

```bash
npm ci
npm run dev
```

| 確かめること | コマンド               |
| ------------ | ---------------------- |
| 書式         | `npm run format:check` |
| 書き方       | `npm run lint`         |
| 型           | `npm run typecheck`    |
| テスト       | `npm test`             |
| ビルド       | `npm run build`        |

同じ確かめを、PR のたびに GitHub Actions でも流します。

## 手元で遊ぶ

1. `.env.example` を写して `.env.local` を作り、`GEMINI_API_KEY` に Gemini の鍵を入れる
2. 顔も描かせるときは、`PORTRAIT_ENABLED=true` にし、`PORTRAIT_TOKEN_SECRET` に 32 文字以上のでたらめな文字を入れる（作り方は `.env.example` に書いてある）
3. `npm run dev` を流し、出てきた `http://localhost:5173/` を開く

ギャラリーも動かすときは、`GALLERY_ENABLED=true` にし、`GALLERY_SECRET` と `GALLERY_ADMIN_PASSWORD` も入れます。手元では、保存先はメモリーの中のデータベースになり、`npm run dev` を止めると消えます（`DATABASE_URL` を書いても、本番のデータベースは使いません）。管理者の画面は、URL の終わりに `#admin` を付けて開きます。

`.env.local` を変えたら、`npm run dev` を止めて流し直します。**1 回につき、句は約 0.0075 ドル、顔は約 0.034 ドルかかります。**

## ギャラリーの表を作る

本番のデータベース（Neon）に表を作るときに、`.env.local` の `DATABASE_URL` に接続先を入れてから流します。何度流しても、中身は消えません。

```bash
npm run db:migrate
```

## 本物の AI で試す

`.env.example` を写して `.env.local` を作り、Gemini の鍵を入れてから流します。**有料の API を約 90 回呼びます**。

```bash
npm run test:live
```

作られた句を画面に出し、深刻な悩みの例文がすべて相談の案内になることを確かめます。公開の前と、モデルや指示文を変えたときに流します（要件定義書 4.2）。

```bash
npm run test:live:portrait
```

8 つの表情を 1 枚ずつ描き、`live-output/` に保存します（**約 0.27 ドル**）。顔つきと表情は、目で見て確かめます。
