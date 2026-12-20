/**
 * Pretend Google Drive, Dropbox and OneDrive: files live in a Map and nothing
 * leaves the test. Set `damage` to change what is stored, `refuse` to turn
 * uploads away, or `failWith` to a status for every delete and list request.
 */

const ok = (text) => ({
  ok: true,
  status: 200,
  text: async () => text,
  json: async () => JSON.parse(text),
});

const failed = (status, error = {}) => ({
  ok: false,
  status,
  json: async () => error,
});

const readBlob = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

const fakeGapi = (cloud, files) => ({
  load: (_name, done) => done(),
  client: {
    init: async () => {},
    setToken: () => {},
    drive: {
      files: {
        list: async ({ q }) => ({
          result: {
            files: q.includes("in parents")
              ? [...files].map(([id, { name, text }]) => ({
                  id,
                  name,
                  size: text.length,
                  createdTime: "2026-12-01T00:00:00.000Z",
                }))
              : [{ id: "folder", name: "Vet-Rate-Backups" }],
          },
        }),
        get: async ({ fileId, alt }) => {
          if (!files.has(fileId)) throw new Error("not found");
          const { text, description } = files.get(fileId);
          return alt ? { body: text } : { result: { description } };
        },
        // The Google client rejects with a response, not with an Error.
        delete: async ({ fileId }) => {
          const status = cloud.failWith ?? (files.has(fileId) ? null : 404);
          if (status) {
            const error = { status, result: { error: { message: "no" } } };
            throw error;
          }
          files.delete(fileId);
        },
      },
    },
  },
});

const fakeGoogle = (cloud) => ({
  accounts: {
    oauth2: {
      initTokenClient: (config) => {
        const client = {
          callback: config.callback,
          requestAccessToken: () =>
            cloud.blockPopup
              ? config.error_callback?.({ type: "popup_failed_to_open" })
              : client.callback({ access_token: "fake-token" }),
        };
        return client;
      },
      revoke: (_token, done) => done(),
    },
  },
});

// The list and delete requests of Dropbox and OneDrive; null for any other.
function fakeListAndDelete(cloud, files) {
  const remove = (id) => {
    cloud.deletes.push(id);
    if (cloud.failWith) return failed(cloud.failWith);
    return files.delete(id) ? ok("{}") : null;
  };
  const list = () => [...files].map(([id, { name }]) => ({ id, name }));

  return (url, { method, body }) => {
    if (url.endsWith("/files/delete_v2")) {
      const answer = remove(JSON.parse(body).path);
      return answer ?? failed(409, { error_summary: "path_lookup/not_found/" });
    }
    if (url.endsWith("/files/list_folder")) {
      if (cloud.failWith) return failed(cloud.failWith);
      const entries = list().map((file) => ({
        ...file,
        ".tag": "file",
        path_display: file.id,
      }));
      return ok(JSON.stringify({ entries }));
    }
    if (url.endsWith("/children")) {
      if (cloud.failWith) return failed(cloud.failWith);
      return ok(JSON.stringify({ value: list() }));
    }
    const item = /\/drive\/items\/([^/]+)$/.exec(url);
    if (item && method === "DELETE") return remove(item[1]) ?? failed(404);
    return null;
  };
}

export function createFakeCloud({ email = "pat@example.com" } = {}) {
  const files = new Map();
  const cloud = {
    files,
    uploads: 0,
    deletes: [],
    damage: null,
    refuse: false,
    failWith: null,
    email,
  };
  let nextId = 1;

  const store = (name, text, description) => {
    cloud.uploads += 1;
    if (cloud.refuse) {
      const error = { error: { message: "full" }, error_summary: "full" };
      return { ok: false, status: 507, json: async () => error };
    }
    const id = `file_${nextId++}`;
    files.set(id, {
      name,
      text: cloud.damage ? cloud.damage(text) : text,
      description,
    });
    return ok(JSON.stringify({ id, name, path_display: id }));
  };

  const read = (id) =>
    files.has(id) ? ok(files.get(id).text) : { ok: false, status: 404 };

  const listOrDelete = fakeListAndDelete(cloud, files);
  cloud.fetch = async (url, { headers, body, method } = {}) => {
    const answer = listOrDelete(url, { method, body });
    if (answer) return answer;
    if (url.includes("/oauth2/v2/userinfo")) {
      return cloud.email
        ? ok(JSON.stringify({ email: cloud.email, name: "Pat Example" }))
        : { ok: false, status: 403 };
    }
    if (url.includes("/upload/drive/")) {
      const metadata = JSON.parse(await readBlob(body.get("metadata")));
      return store(
        metadata.name,
        await readBlob(body.get("file")),
        metadata.description,
      );
    }
    if (url.endsWith("/files/upload")) {
      return store(JSON.parse(headers["Dropbox-API-Arg"]).path, body);
    }
    if (url.endsWith("/files/download")) {
      return read(JSON.parse(headers["Dropbox-API-Arg"]).path);
    }
    if (url.includes("/special/approot:/") && body) {
      return store(url.split("/").at(-2).replace(":", ""), body);
    }
    const oneDriveFile = /\/drive\/items\/([^/]+)\/content$/.exec(url);
    if (oneDriveFile) return read(oneDriveFile[1]);
    throw new Error(`Unexpected request: ${url}`);
  };

  cloud.gapi = fakeGapi(cloud, files);
  cloud.google = fakeGoogle(cloud);
  return cloud;
}
