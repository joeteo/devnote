import { COLOR_NAMES_NOTE } from "@shared/scene/marks.js";

/**
 * 그림 표시 형식 안내(설계서 11.4절). get_style_guide 와 표시 도구 설명이 같이 쓴다. AI 만 읽으므로 영어로 쓴다.
 */
export const MARKS_GUIDE = `Marks are drawn over the original image and stay editable in the app's image editor; the original pixels are kept. Coordinates and sizes are pixels of the original image (x to the right, y down from its top-left). Styles are optional; the defaults match the app's editor: red (#f03e3e) lines that look 3 px wide in the note. The note shows images at most 720 px wide (1080 px in a landscape note), so on a wider image every default width and size is multiplied by (image width / that width); do the same with your own width or size values (e.g. width 3 on a 1440 px wide image looks 1.5 px in a portrait note; use 6).
- {"type":"rect"|"ellipse","x":..,"y":..,"w":..,"h":..}: outline a box (ellipse fits the box). Optional: color, width (line px), line ("solid"|"dashed"|"dotted"), fill ("none"|"translucent"|"solid"), fill_color.
- {"type":"arrow","from":[x,y],"to":[x,y]}: arrowhead at "to". Optional: color, width, line, both_ends, head ("triangle"|"arrow"); "points":[[x,y],...] instead of from/to for a bent arrow.
- {"type":"line","from":[x,y],"to":[x,y]}: same options without heads.
- {"type":"text","x":..,"y":..,"text":".."}: text box with its top-left at x,y. Optional: w (wraps inside it; default fits the text), size (font px), color, background, border (null for none), align ("left"|"center"|"right", default "center"; the text is also centered vertically). "\\n" breaks lines.
- {"type":"counter","x":..,"y":..}: numbered circle centered at x,y. Optional: number (default: next number), size (radius px), color, text_color.
- {"type":"highlight","x":..,"y":..,"w":..,"h":..}: translucent highlighter band over the box (yellow by default). Optional: color.
- {"type":"mosaic"|"blur","x":..,"y":..,"w":..,"h":..}: hides what is in the box (tokens, emails, internal IPs). Optional: strength (px).
${COLOR_NAMES_NOTE}`;
