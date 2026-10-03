/// <reference types="vite/client" />
interface Window {
  Telegram?: {
    WebApp: {
      initData: string;
      ready(): void;
      expand(): void;
      colorScheme?: string;
      setHeaderColor?(color: string): void;
      setBackgroundColor?(color: string): void;
    };
  };
}
