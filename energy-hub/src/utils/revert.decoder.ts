export function revertReason(err: any): string {
	return (
		err?.revert?.name ??
		err?.reason ??
		err?.shortMessage ??
		err?.message ??
		'unknown error'
	);
}