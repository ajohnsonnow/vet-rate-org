/**
 * Pretend Google Drive, Dropbox and OneDrive: files live in a Map and nothing
 * leaves the test. Set `damage` to change what is stored, or `refuse` to turn
 * uploads away.
 */

const ok = (text) => ({
  ok: true,
  status: 200,
  text: async () => text,
  json: async () => JSON.parse(text),
});

const readBlob = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

const fakeGapi = (files) => ({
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
        get: async ({ fileId }) => {
          if (!files.has(fileId)) throw new Error("not found");
          return { body: files.get(fileId).text };
        },
        delete: async ({ fileId }) => files.delete(fileId),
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

export function createFakeCloud({ email = "pat@example.com" } = {}) {
  const files = new Map();
  const cloud = { files, uploads: 0, damage: null, refuse: false, email };
  let nextId = 1;

  const store = (name, text) => {
    cloud.uploads += 1;
    if (cloud.refuse) {
      const error = { error: { message: "full" }, error_summary: "full" };
      return { ok: false, status: 507, json: async () => error };
    }
    const id = `file_${nextId++}`;
    files.set(id, { name, text: cloud.damage ? cloud.damage(text) : text });
    return ok(JSON.stringify({ id, name, path_display: id }));
  };

  const read = (id) =>
    files.has(id) ? ok(files.get(id).text) : { ok: false, status: 404 };

  cloud.fetch = async (url, { headers, body } = {}) => {
    if (url.includes("/oauth2/v2/userinfo")) {
      return cloud.email
        ? ok(JSON.stringify({ email: cloud.email, name: "Pat Example" }))
        : { ok: false, status: 403 };
    }
    if (url.includes("/upload/drive/")) {
      const metadata = JSON.parse(await readBlob(body.get("metadata")));
      return store(metadata.name, await readBlob(body.get("file")));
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

  cloud.gapi = fakeGapi(files);
  cloud.google = fakeGoogle(cloud);
  return cloud;
}
