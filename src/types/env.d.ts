/** No index signature on `import.meta.env`: reading a `VITE_*` value not listed below fails tsc. */
interface ViteTypeOptions {
	strictImportMetaEnv: unknown;
}

/** Every `VITE_*` value the app reads from `import.meta.env`; `.env.example` explains each. */
interface ImportMetaEnv {
	readonly VITE_ADS_MODULE?: string;
	readonly VITE_APP_VERSION?: string;
	readonly VITE_DEV_API_ORIGIN?: string;
	readonly VITE_ENABLE_ADS?: string;
	readonly VITE_ENABLE_REPORTING?: string;
	readonly VITE_IMAGE_OPTIMIZER?: string;
	readonly VITE_SENTRY_DSN?: string;
}
