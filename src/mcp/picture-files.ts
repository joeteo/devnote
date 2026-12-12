import { stat } from "node:fs/promises";
import { PICTURE_FILE_MAX_BYTES, pictureFilesOf, type MarkEdits } from "@shared/scene/marks.js";

/** 표시가 넣을 그림 파일(picture 의 file)마다 문제를 돌려준다. 파일이 있고 너무 크지 않은지 본다 */
export async function pictureFileProblems(edits: MarkEdits): Promise<string[]> {
  const problems: string[] = [];
  for (const path of pictureFilesOf(edits)) {
    const info = await stat(path).catch(() => null);
    if (info === null || !info.isFile()) problems.push(`${path}: no such file`);
    else if (info.size > PICTURE_FILE_MAX_BYTES) problems.push(`${path}: larger than ${PICTURE_FILE_MAX_BYTES / 1024 / 1024} MB`);
  }
  return problems;
}
