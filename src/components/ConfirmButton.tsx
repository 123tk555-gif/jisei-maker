import { useState } from 'react';

interface ConfirmButtonProps {
  label: string;
  question: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}

/** 押したあとに、もう一度確かめるボタン */
export function ConfirmButton(props: ConfirmButtonProps) {
  const { label, question, confirmLabel, disabled, onConfirm } = props;
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) {
    return (
      <button type="button" className="small" disabled={disabled} onClick={() => setIsAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <button
        type="button"
        className="small primary"
        disabled={disabled}
        onClick={() => {
          setIsAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      {/* うっかり進めないよう、初めは「やめる」に移る */}
      <button type="button" className="small" ref={focusOnMount} onClick={() => setIsAsking(false)}>
        やめる
      </button>
    </div>
  );
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();
