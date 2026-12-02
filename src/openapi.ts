// Halime Beyza Eşgünoğlu, 2024502111
import { createRoute, z } from "@hono/zod-openapi";

export const Credentials = z.object({
  email: z.email(),
  password: z.string().min(8),
});

export const TaskBody = z.object({
  title: z.string().trim().min(1).max(100),
  status: z.enum(["todo", "in-progress", "done"]).default("todo"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  description: z.string().max(500).nullable().optional(),
  dueDate: z.string().max(50).nullable().optional(),
});

export const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["todo", "in-progress", "done"]).optional(),
});

export const ErrorSchema = z.object({
  error: z.string(),
  issues: z.array(z.unknown()).optional(),
  requestId: z.string().optional(),
});

export const TaskSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  title: z.string(),
  status: z.enum(["todo", "in-progress", "done"]),
  priority: z.enum(["low", "medium", "high"]),
  description: z.string().nullable(),
  dueDate: z.string().nullable(),
  attachment: z.string().nullable(),
  deletedAt: z.number().int().nullable(),
  createdAt: z.number().int(),
});

export type TaskRecord = z.infer<typeof TaskSchema>;

const IdParams = z.object({ id: z.string() });
const jsonError = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});
const bearerAuth = [{ Bearer: [] }];

export const routes = {
  health: createRoute({
    method: "get",
    path: "/health",
    tags: ["Health"],
    responses: {
      200: {
        description: "API is up",
        content: { "application/json": { schema: z.object({ ok: z.boolean() }) } },
      },
    },
  }),

  register: createRoute({
    method: "post",
    path: "/auth/register",
    tags: ["Auth"],
    request: {
      body: { content: { "application/json": { schema: Credentials } } },
    },
    responses: {
      201: {
        description: "User created",
        content: {
          "application/json": {
            schema: z.object({ id: z.number().int(), email: z.string() }),
          },
        },
      },
      400: jsonError("Validation failed"),
      409: jsonError("Email already registered"),
    },
  }),

  login: createRoute({
    method: "post",
    path: "/auth/login",
    tags: ["Auth"],
    request: {
      body: { content: { "application/json": { schema: Credentials } } },
    },
    responses: {
      200: {
        description: "JWT token",
        content: { "application/json": { schema: z.object({ token: z.string() }) } },
      },
      400: jsonError("Validation failed"),
      401: jsonError("Invalid email or password"),
      429: jsonError("Too many failed login attempts"),
    },
  }),

  me: createRoute({
    method: "get",
    path: "/api/me",
    tags: ["User"],
    security: bearerAuth,
    responses: {
      200: {
        description: "Current user id",
        content: {
          "application/json": { schema: z.object({ userId: z.number().int() }) },
        },
      },
      401: jsonError("Unauthorized"),
    },
  }),

  summary: createRoute({
    method: "get",
    path: "/api/me/summary",
    tags: ["User"],
    security: bearerAuth,
    responses: {
      200: {
        description: "Task counts per status",
        content: {
          "application/json": {
            schema: z.object({
              todo: z.number().int(),
              "in-progress": z.number().int(),
              done: z.number().int(),
            }),
          },
        },
      },
      401: jsonError("Unauthorized"),
    },
  }),

  adminUsers: createRoute({
    method: "get",
    path: "/api/admin/users",
    tags: ["Admin"],
    security: bearerAuth,
    responses: {
      200: {
        description: "All users (admin only)",
        content: {
          "application/json": {
            schema: z.object({
              users: z.array(z.object({
                id: z.number().int(),
                email: z.string(),
                role: z.enum(["user", "admin"]),
                createdAt: z.number().int(),
              })),
            }),
          },
        },
      },
      401: jsonError("Unauthorized"),
      403: jsonError("Forbidden"),
    },
  }),

  listTasks: createRoute({
    method: "get",
    path: "/api/tasks",
    tags: ["Tasks"],
    security: bearerAuth,
    request: { query: ListQuery },
    responses: {
      200: {
        description: "Paginated tasks list",
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(TaskSchema),
              page: z.number().int(),
              limit: z.number().int(),
              total: z.number().int(),
            }),
          },
        },
      },
      400: jsonError("Invalid query parameters"),
      401: jsonError("Unauthorized"),
    },
  }),

  createTask: createRoute({
    method: "post",
    path: "/api/tasks",
    tags: ["Tasks"],
    security: bearerAuth,
    request: {
      body: { content: { "application/json": { schema: TaskBody } } },
    },
    responses: {
      201: {
        description: "Task created",
        content: { "application/json": { schema: TaskSchema } },
      },
      400: jsonError("Validation failed"),
      401: jsonError("Unauthorized"),
    },
  }),

  getTask: createRoute({
    method: "get",
    path: "/api/tasks/{id}",
    tags: ["Tasks"],
    security: bearerAuth,
    request: { params: IdParams },
    responses: {
      200: {
        description: "Single task",
        content: { "application/json": { schema: TaskSchema } },
      },
      401: jsonError("Unauthorized"),
      404: jsonError("Task not found"),
    },
  }),

  updateTask: createRoute({
    method: "put",
    path: "/api/tasks/{id}",
    tags: ["Tasks"],
    security: bearerAuth,
    request: {
      params: IdParams,
      body: { content: { "application/json": { schema: TaskBody } } },
    },
    responses: {
      200: {
        description: "Updated task",
        content: { "application/json": { schema: TaskSchema } },
      },
      400: jsonError("Validation failed"),
      401: jsonError("Unauthorized"),
      404: jsonError("Task not found"),
    },
  }),

  deleteTask: createRoute({
    method: "delete",
    path: "/api/tasks/{id}",
    tags: ["Tasks"],
    security: bearerAuth,
    request: { params: IdParams },
    responses: {
      200: {
        description: "Task soft-deleted",
        content: { "application/json": { schema: z.object({ ok: z.boolean() }) } },
      },
      401: jsonError("Unauthorized"),
      404: jsonError("Task not found"),
    },
  }),

  restoreTask: createRoute({
    method: "post",
    path: "/api/tasks/{id}/restore",
    tags: ["Tasks"],
    security: bearerAuth,
    request: { params: IdParams },
    responses: {
      200: {
        description: "Task restored",
        content: { "application/json": { schema: TaskSchema } },
      },
      401: jsonError("Unauthorized"),
      404: jsonError("Deleted task not found"),
    },
  }),
};

export const SWAGGER_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tasks API — OpenAPI Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    SwaggerUIBundle({ url: "/openapi.json", dom_id: "#swagger-ui" });
  </script>
</body>
</html>`;
