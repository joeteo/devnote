import { appJobFileOf } from "@shared/app-job.js";
import { startApp } from "@main/app.js";
import { runAppJob } from "@main/jobs/run-job.js";

/**
 * 메인 프로세스 진입점. 보통은 앱으로 뜨고, MCP 서버가 일(--devnote-job)을 맡기면 창 없이 그 일만 하고 끝난다(설계서 11.6절).
 */
const jobFile = appJobFileOf(process.argv);
if (jobFile === null) startApp();
else runAppJob(jobFile);
