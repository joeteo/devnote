import type { ReactNode } from "react";

/** 한 줄: 왼쪽에 이름과 설명, 오른쪽에 조작. */
export function SettingsRow({ name, description, children }: { readonly name: string; readonly description: string; readonly children: ReactNode }) {
  return (
    <div className="settings-item">
      <div className="settings-item-text">
        <div className="settings-item-name">{name}</div>
        <div className="settings-item-description">{description}</div>
      </div>
      <div className="settings-item-control">{children}</div>
    </div>
  );
}
