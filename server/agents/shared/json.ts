/* Loose JSON record type used by agent parsers when reading external log formats. */

// biome-ignore lint/suspicious/noExplicitAny: external agent logs have untyped, evolving JSON shapes
export type Json = Record<string, any>;
