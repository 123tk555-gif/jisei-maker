import type {
  AdminListResponse,
  AdminView,
  GalleryCheerResponse,
  GalleryListResponse,
  GalleryMeResponse,
  GalleryMineResponse,
  GalleryPostRequest,
  GalleryPostResponse,
  GallerySort,
} from '../../shared/schema';
import { send } from './api';

const TIMEOUT_MS = 30_000;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await send(method, `/gallery-api/${path}`, { body, timeoutMs: TIMEOUT_MS })) as T;
}

/** 自分の状態を尋ねる。利用者の印（Cookie）がなければ、この返事で届く */
export const fetchMe = () => call<GalleryMeResponse>('GET', 'me');
export const fetchPosts = (sort: GallerySort, page: number) =>
  call<GalleryListResponse>('GET', `posts?sort=${sort}&page=${page}`);
export const fetchMine = () => call<GalleryMineResponse>('GET', 'mine');
export const publishPost = (request: GalleryPostRequest) =>
  call<GalleryPostResponse>('POST', 'posts', request);
export const withdrawPost = (id: string) => call('DELETE', `posts/${id}`);
export const cheerPost = (id: string, isCheered: boolean) =>
  call<GalleryCheerResponse>(isCheered ? 'POST' : 'DELETE', `posts/${id}/cheer`);
export const reportPost = (id: string) => call('POST', `posts/${id}/report`);

export const enterAdmin = (password: string) => call('POST', 'admin/session', { password });
export const leaveAdmin = () => call('DELETE', 'admin/session');
export const fetchAdminPosts = (view: AdminView, page: number) =>
  call<AdminListResponse>('GET', `admin/posts?view=${view}&page=${page}`);
export const hidePost = (id: string) => call('POST', `admin/posts/${id}/hide`);
export const restorePost = (id: string) => call('POST', `admin/posts/${id}/restore`);
export const removePost = (id: string) => call('DELETE', `admin/posts/${id}`);
