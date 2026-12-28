import { useRef, useState, type FormEvent } from 'react';
import {
  countCharacters,
  NICKNAME_MAX_LENGTH,
  type GalleryPostResponse,
} from '../../shared/schema';
import { toMessage } from '../lib/api';
import { publishPost } from '../lib/gallery-api';
import type { Portrait, Verse } from '../useVerse';

interface PublishFormProps {
  verse: Verse & { galleryToken: string };
  portrait: Portrait;
  /** 次の句を詠んでいる間は載せさせない。届くとこの欄が入れ替わり、結果を伝えられなくなる */
  disabled: boolean;
  /** 載せている間は true。その間は、次の句を頼ませないこと */
  onSending: (isSending: boolean) => void;
  /** 利用者の印（Cookie）がなければ、もらっておく */
  onPrepare: () => Promise<void>;
  onOpenGallery: () => void;
  onOpenMine: () => void;
}

/** 句をギャラリーに載せる欄。句ごとに作り直すこと（key に掲載券を渡す） */
export function PublishForm(props: PublishFormProps) {
  const { verse, portrait, disabled, onSending, onPrepare, onOpenGallery, onOpenMine } = props;
  const nicknameRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [nickname, setNickname] = useState('');
  const [showsWorry, setShowsWorry] = useState(false);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [published, setPublished] = useState<GalleryPostResponse | null>(null);

  if (published) {
    return (
      <div className="publish">
        <p tabIndex={-1} ref={focusOnMount}>
          {describePublished(published)}
        </p>
        {published.isNew ? (
          <button type="button" onClick={onOpenGallery}>
            ギャラリーを見る
          </button>
        ) : (
          <button type="button" onClick={onOpenMine}>
            載せた内容を確かめる
          </button>
        )}
      </div>
    );
  }
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)}>
        ギャラリーに載せる
      </button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSending || disabled) return;
    const name = nickname.trim();
    const length = countCharacters(name);
    if (length > NICKNAME_MAX_LENGTH) {
      setProblem(`${NICKNAME_MAX_LENGTH} 文字までにしてください（今は ${length} 文字）。`);
      nicknameRef.current?.focus();
      return;
    }
    setIsSending(true);
    onSending(true);
    setError('');
    try {
      await onPrepare();
      const reply = await publishPost({
        galleryToken: verse.galleryToken,
        ...(portrait.status === 'done' && portrait.galleryToken
          ? { face: { token: portrait.galleryToken, data: portrait.face.src.split(',')[1]! } }
          : {}),
        ...(name ? { nickname: name } : {}),
        ...(showsWorry ? { worry: verse.worry } : {}),
      });
      setPublished(reply);
    } catch (reason) {
      setError(toMessage(reason));
      setIsSending(false);
    }
    onSending(false);
  };

  return (
    <form className="publish" aria-labelledby="publish-heading" onSubmit={submit} noValidate>
      <h3 id="publish-heading" tabIndex={-1} ref={focusOnMount}>
        ギャラリーに載せる
      </h3>
      <p>
        載せた句は、URL
        を知っている人のだれからも見えます。だれかを傷つける内容は、管理者が消すことがあります。
      </p>
      <p>
        出来事を見せなくても、句から伝わることがあります。知られたくない内容や個人情報がないか、確かめてください。
      </p>
      {portrait.status === 'drawing' && (
        <p className="post-state">
          顔が入るまで待つと、顔も載ります。先に載せた句に、あとから顔は足せません。
        </p>
      )}
      <label htmlFor="nickname">呼び名（なくてもよい）</label>
      <input
        ref={nicknameRef}
        id="nickname"
        type="text"
        autoComplete="off"
        placeholder="名無しの浪人"
        value={nickname}
        aria-invalid={problem !== ''}
        aria-describedby="nickname-note nickname-problem"
        onChange={(event) => {
          setNickname(event.target.value.replace(/[\p{Cc}\u2028\u2029]/gu, ' '));
          setProblem('');
        }}
      />
      <p id="nickname-problem" className="problem">
        {problem}
      </p>
      <p id="nickname-note" className="note">
        {NICKNAME_MAX_LENGTH} 文字まで。本名は書かないでください。
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={showsWorry}
          onChange={(event) => setShowsWorry(event.target.checked)}
        />
        <span>出来事も見せる（「{verse.worry}」）</span>
      </label>
      <p role="alert">{error}</p>
      <button type="submit" className="primary" disabled={isSending || disabled}>
        {isSending ? '載せています…' : 'この内容で載せる'}
      </button>
      <button type="button" disabled={isSending} onClick={() => setIsOpen(false)}>
        やめる
      </button>
    </form>
  );
}

/** 返事が届かずに送り直すと、前の内容で載っていることがある。変えたつもりの内容と違うおそれを伝える */
function describePublished({ status, isNew }: GalleryPostResponse): string {
  if (status === 'hidden')
    return 'この句はすでに載せてあり、確認中のため、ほかの人には見えません。';
  if (isNew) return 'ギャラリーに載せました。一覧に出るまで、10 秒ほどかかることがあります。';
  return 'この句は、前に送った内容で、すでに載っています。呼び名や出来事の見せ方は、今回の内容には変わっていません。見せたくないものがあれば、取り下げてください。';
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();
