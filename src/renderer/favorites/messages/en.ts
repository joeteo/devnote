export const en = {
  sectionTitle: "Favorites",
  listLabel: "Favorite notes",
  addFavorite: "Add to favorites",
  removeFavorite: "Remove from favorites",
  removeFavorites: (count: number) => (count > 1 ? `Remove ${count} notes from favorites` : "Remove from favorites"),
  removeAll: "Remove all",
  removedAll: (count: number) => (count === 1 ? "Removed 1 note from favorites" : `Removed ${count} notes from favorites`),
  undo: "Undo",
  revealInTree: "Show in tree",
  addOpenNoteCommand: "Add open note to favorites",
  removeOpenNoteCommand: "Remove open note from favorites",
  saveFailed: "Couldn't save favorites",
};
