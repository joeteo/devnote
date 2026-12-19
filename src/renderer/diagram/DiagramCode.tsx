import { useLayoutEffect, useRef } from "react";

interface DiagramCodeProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** 강조할 글 자리(start 포함, end 제외). 바뀌면 그 자리가 보이게 굴린다 */
  readonly highlight?: { readonly start: number; readonly end: number } | null;
}

/** 다이어그램 코드 칸. 고른 것의 코드를 글 칸 뒤 띠로 강조한다(커서는 옮기지 않는다) */
export function DiagramCode({ label, value, onChange, highlight }: DiagramCodeProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const start = highlight?.start ?? -1;
  const end = highlight?.end ?? -1;

  useLayoutEffect(() => {
    const area = areaRef.current;
    const mark = backdropRef.current?.querySelector("mark");
    if (area === null || mark === null || mark === undefined) return;
    const top = mark.offsetTop;
    const bottom = top + mark.offsetHeight;
    if (top < area.scrollTop || bottom > area.scrollTop + area.clientHeight) area.scrollTop = Math.max(0, top - area.clientHeight / 3);
    if (backdropRef.current !== null) backdropRef.current.scrollTop = area.scrollTop;
  }, [start, end]);

  const marked = start >= 0 && end <= value.length && start < end;
  return (
    <div className="diagram-code-box">
      <div ref={backdropRef} className="diagram-code-backdrop" aria-hidden>
        {marked ? (
          <>
            {value.slice(0, start)}
            <mark>{value.slice(start, end)}</mark>
            {value.slice(end)}
          </>
        ) : (
          value
        )}
        {"\n"}
      </div>
      <textarea
        ref={areaRef}
        className="diagram-code"
        aria-label={label}
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onScroll={(event) => {
          if (backdropRef.current !== null) backdropRef.current.scrollTop = event.currentTarget.scrollTop;
        }}
      />
    </div>
  );
}
