/**
 * Normalize thrown errors into HTTP status + user-facing message(s).
 */
export function formatServiceError(error) {
  if (!error) {
    return { status: 500, message: "Server error" };
  }

  if (error.status && error.message) {
    return {
      status: error.status,
      message: error.message,
      errors: error.errors,
    };
  }

  if (error.name === "ValidationError" && error.errors) {
    const details = Array.isArray(error.errors)
      ? error.errors.map((message) => ({ message }))
      : Object.entries(error.errors).map(([field, detail]) => ({
          field,
          message: detail.message,
        }));
    return {
      status: 400,
      message: details.map((detail) => detail.message).join(", ") || error.message,
      errors: details,
    };
  }

  if (error.code === 11000) {
    const fields = Object.keys(error.keyPattern ?? {});
    const field = fields[0] || "field";
    return {
      status: 400,
      message: `${field} must be unique`,
      errors: fields.map((name) => ({
        field: name,
        message: `${name} must be unique`,
      })),
    };
  }

  if (error.name === "CastError") {
    return { status: 400, message: `Invalid ${error.path}` };
  }

  return {
    status: 500,
    message: error.message || "Server error",
  };
}
