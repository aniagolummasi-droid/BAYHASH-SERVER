const DEFAULT_CLIENT_ORIGIN = 'http://localhost:5173';

export function getPrimaryClientOrigin() {
	const origins = String(process.env.CLIENT_ORIGIN || '')
		.split(',')
		.map((origin) => origin.trim())
		.filter(Boolean);

	return (origins[0] || DEFAULT_CLIENT_ORIGIN).replace(/\/+$/, '');
}

export function buildPasswordResetUrl(token) {
	const resetUrl = new URL('/reset-password', `${getPrimaryClientOrigin()}/`);
	resetUrl.searchParams.set('token', String(token));
	return resetUrl.toString();
}