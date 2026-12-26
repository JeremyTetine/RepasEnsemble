declare module 'react-native-web' {
  export function unstable_createElement(
    type: string,
    props?: Record<string, unknown> | null,
    ...children: any[]
  ): any;
}
