import { Star } from "lucide-react";
import { useTreeStore } from "../tree/tree-store.js";
import { favoritableNote } from "./favorites-model.js";
import { toggleFavorites, useFavoritesStore } from "./favorites-store.js";
import { favoritesText } from "./messages/index.js";

/** 노트 제목 오른쪽의 채운 별. 즐겨찾기한 노트에만 보이고 누르면 해제한다 */
export function FavoriteMark({ noteId }: { readonly noteId: string }) {
  const favorite = useFavoritesStore((state) => state.ids.includes(noteId));
  const note = useTreeStore((state) => (favorite ? favoritableNote(state.index, noteId) : null));
  if (note === null) return null;
  const label = favoritesText().removeFavorite;
  return (
    <button type="button" className="favorite-mark" title={label} aria-label={label} onClick={() => void toggleFavorites([note])}>
      <Star size={18} strokeWidth={1.5} fill="var(--favorite)" aria-hidden />
    </button>
  );
}
