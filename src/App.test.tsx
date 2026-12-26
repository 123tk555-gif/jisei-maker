import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('最初の画面', () => {
  it('アプリの名前を見出しに出す', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: '歴史的「辞世の句・名言」メーカー' }),
    ).toBeInTheDocument();
  });

  it('18 歳以上の受講生向けであることを伝える', () => {
    render(<App />);
    expect(screen.getByText(/18 歳以上の受講生向け/)).toBeInTheDocument();
  });

  it('AI が作った創作であることを伝える', () => {
    render(<App />);
    expect(
      screen.getByText('AI が作った創作です。実在の人物の発言ではありません。'),
    ).toBeInTheDocument();
  });
});

describe('index.html', () => {
  const html = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');

  it('検索に出ないようにする', () => {
    expect(html.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });

  it('日本語のページであることを示す', () => {
    expect(html.documentElement).toHaveAttribute('lang', 'ja');
  });
});
