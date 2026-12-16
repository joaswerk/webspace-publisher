export class PublishError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "PublishError";
	}
}

export class CollisionError extends PublishError {
	constructor(message: string) {
		super(message);
		this.name = "CollisionError";
	}
}

export class ValidationError extends PublishError {
	constructor(message: string) {
		super(message);
		this.name = "ValidationError";
	}
}

/** Share metadata is unreadable or inconsistent; never overwritten silently. */
export class ShareDataError extends PublishError {
	constructor(message: string) {
		super(message);
		this.name = "ShareDataError";
	}
}
