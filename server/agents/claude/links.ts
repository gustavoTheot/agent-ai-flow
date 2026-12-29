/* The claude:// addresses that open things in the Claude desktop app. */
export const resumeLink = (cliSessionId: string): string =>
  `claude://resume?session=${encodeURIComponent(cliSessionId)}`;

export const newSessionLink = (folder: string, prompt: string): string =>
  `claude://code/new?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(prompt)}`;
