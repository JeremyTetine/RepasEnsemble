declare module 'react-native-web' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export function unstable_createElement(
    type: string,
    props?: Record<string, unknown> | null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...children: any[]
  ): any;
}
