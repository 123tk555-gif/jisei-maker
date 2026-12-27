import { useRef, useState, type FormEvent } from 'react';
import { countCharacters, NICKNAME_MAX_LENGTH, type GalleryStatus } from '../../shared/schema';
import { toMessage } from '../lib/api';
import { publishPost } from '../lib/gallery-api';
import type { Portrait, Verse } from '../useVerse';

interface PublishFormProps {
  verse: Verse & { galleryToken: string };
  portrait: Portrait;
  onOpenGallery: () => void;
}

/** 句をギャラリーに載せる欄。句ごとに作り直すこと（key に掲載券を渡す） */
export function PublishForm({ verse, portrait, onOpenGallery }: PublishFormProps) {
  const nicknameRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [nickname, setNickname] = useState('');
  const [showsWorry, setShowsWorry] = useState(false);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [published, setPublished] = useState<GalleryStatus | null>(null);

  if (published) {
    return (
      <div className="publish">
        <p tabIndex={-1} ref={focusOnMount}>
          {published === 'visible'
            ? 'ギャラリーに載せました。一覧に出るまで、10 秒ほどかかることがあります。'
            : 'この句は、確認中のため見えません。'}
        </p>
        <button type="button" onClick={onOpenGallery}>
          ギャラリーを見る
        </button>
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
    if (isSending) return;
    const name = nickname.trim();
    const length = countCharacters(name);
    if (length > NICKNAME_MAX_LENGTH) {
      setProblem(`${NICKNAME_MAX_LENGTH} 文字までにしてください（今は ${length} 文字）。`);
      nicknameRef.current?.focus();
      return;
    }
    setIsSending(true);
    setError('');
    try {
      const { status } = await publishPost({
        galleryToken: verse.galleryToken,
        ...(portrait.status === 'done' && portrait.galleryToken
          ? { face: { token: portrait.galleryToken, data: portrait.face.src.split(',')[1]! } }
          : {}),
        ...(name ? { nickname: name } : {}),
        ...(showsWorry ? { worry: verse.worry } : {}),
      });
      setPublished(status);
    } catch (reason) {
      setError(toMessage(reason));
      setIsSending(false);
    }
  };

  return (
    <form className="publish" aria-labelledby="publish-heading" onSubmit={submit} noValidate>
      <h3 id="publish-heading" tabIndex={-1} ref={focusOnMount}>
        ギャラリーに載せる
      </h3>
      <p>
        載せた句は、受講生のだれからも見えます。だれかを傷つける内容は、管理者が消すことがあります。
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
      <button type="submit" className="primary" disabled={isSending}>
        {isSending ? '載せています…' : 'この内容で載せる'}
      </button>
      <button type="button" disabled={isSending} onClick={() => setIsOpen(false)}>
        やめる
      </button>
    </form>
  );
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();
