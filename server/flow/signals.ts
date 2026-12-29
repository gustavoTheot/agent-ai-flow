/* What the words of a request, a reply or a task status say about the stage of the work, in Portuguese or English. */

const anyOf = (...patterns: RegExp[]): RegExp => new RegExp(patterns.map((p) => p.source).join('|'), 'i');

const BUG_WORDS = anyOf(
  /\berros?\b|\berrors?\b|\bbugs?\b|falh(a|ando|ou)|quebr(a|ado|ando|ou)|problema/,
  /\bfail(s|ed|ing|ure|ures)?\b|\bbroken\b|\bcrash(es|ed|ing)?\b|exception|stack ?trace|\b(500|502|503|404)\b/,
  /n[aã]o (est[aá] )?(funciona|funcionando|aparece|aparecendo|abre|abrindo|carrega|carregando|envia|enviando|salva|salvando)/,
  /\b(not|doesn['’]?t|isn['’]?t|won['’]?t|can['’]?t) (work(ing)?|load(ing)?|show(ing)?|open(ing)?|sav(e|ing)|send(ing)?)\b/,
);

/* "test" inside a file name, as in cart.test.ts, is not a request. */
const TEST_WORDS = anyOf(
  /\btest(e|a|ar|em|es)\b|\bvalid(a|ar|e)\b|evid[eê]ncia|\bsimul(a|ar|e)\b/,
  /(?<![.\w-])test(s|ing)?(?![\w-]|\.\w)|\b(validate|verify|evidence|simulate)\b/,
);

const NOT_REPRODUCED = anyOf(
  /n[aã]o (consegui|foi poss[ií]vel|deu para) reproduzir|n[aã]o reproduzi/,
  /\b(could ?n['’]?t|could not|unable to|can['’]?t|cannot|was ?n['’]?t able to|was not able to|did ?n['’]?t|did not) reproduce/,
  /\bnot (be )?reproduc(ed|ible)\b/,
);

const REPRODUCED = anyOf(
  /consegui reproduzir|\breproduzi\b|erro reproduzido|bug reproduzido|confirmei o (erro|bug)/,
  /\b(was able to|managed to|successfully) reproduced?\b|\b(i|we|i['’]ve|we['’]ve) reproduced\b/,
  /\b(bug|issue|error|problem) (is |was )?reproduced\b|\bconfirmed the (bug|error|issue)\b/,
);

const DONE_STATUS = anyOf(/conclu|\bdone\b|closed|fechad|resolvid|finalizad/, /resolved|\bcompleted?\b/);

export const mentionsBug = (prompt: string): boolean => BUG_WORDS.test(prompt);

/** A request to check that something works, as opposed to looking into the code. */
export const asksForTesting = (prompt: string): boolean => TEST_WORDS.test(prompt);

export function reproductionSignal(reply: string): 'reproduced' | 'not_reproduced' | null {
  if (NOT_REPRODUCED.test(reply)) return 'not_reproduced';
  return REPRODUCED.test(reply) ? 'reproduced' : null;
}

export const isDoneStatus = (status: string | null | undefined): boolean => !!status && DONE_STATUS.test(status);
