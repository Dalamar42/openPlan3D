// SvelteKit's $app/paths for an app served at the root, with no base or assets path.
// Like the real asset(), it accepts a path with or without the leading slash.
export const asset = (file: string) => `/${file.replace(/^\//, '')}`;
