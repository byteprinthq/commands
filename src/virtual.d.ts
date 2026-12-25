declare module 'virtual:words' {
    const words: Record<string, () => Promise<unknown>>;
    export default words;
}
declare module 'virtual:words/games' {
    const words: Record<string, () => Promise<unknown>>;
    export default words;
}
