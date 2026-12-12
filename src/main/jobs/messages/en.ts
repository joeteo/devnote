export const en = {
  imageUnreadable: "Couldn't read the image. Make sure it's a PNG or JPEG file.",
  pictureUnreadable: (path: string) => `Couldn't read the picture file ${path}.`,
  exportTimedOut: "Export didn't finish in time.",
  exportViewCrashed: (reason: string) => `The export view crashed (${reason}).`,
  marksTimedOut: "Drawing the marks didn't finish in time.",
  marksViewCrashed: (reason: string) => `The drawing view crashed (${reason}).`,
};
