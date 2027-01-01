package com.healtoletgo.bellsilence;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.BindException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

/**
 * The shell's side of your devices (DESIGN.md, "Devices"; src/native.ts `Shell`): this device said to
 * be here and the others found, by Bonjour (`_bellsilence._tcp`, the instance name its id, the TXT record
 * only {v}); a listener that serves only /window and /sync, each request handed to the page and its
 * answer returned; and a POST to another's /sync. The exchange itself is the page's: nothing here
 * reads what passes through. Its port, cap, waits, routes and the window's CSP are the desktop app's
 * (desktop/shell.ts) and the iPhone's (Devices.swift), kept the same by hand: three languages, one table.
 */
final class Devices {

    interface Tell {
        /** how the page hears: a request (n, path, body), or a device found */
        void tell(String event, JSObject data);
        /** a failure no call waits for */
        void problem(String doing, Exception e);
        /** a failure the person was not doing anything about: for the messages log, with no card */
        void note(String doing, Exception e);
    }

    /** the named port, and how many after it are tried when it is taken */
    private static final int PORT = 8742, TRIES = 20;
    /** a body over this is refused before it is read; and all bodies held at once */
    private static final long CAP = 64L << 20;
    /** the longest a request's head may be */
    private static final int HEAD = 16 << 10;
    /** how long the page has to answer a request, and another device to answer one */
    private static final int WAIT_MS = 30_000;
    /** how long another device has to take a connection: one asleep or gone is passed over quickly */
    private static final int CONNECT_MS = 4000;
    private static final String TYPE = "_bellsilence._tcp";
    private static final String CSP =
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    private static final Pattern ADDRESS = Pattern.compile("((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d):[1-9]\\d{0,4}");

    private final Context context;
    private final Tell page;
    private final NsdManager nsd;
    /** each connection on a thread of its own */
    private final ExecutorService lines = Executors.newCachedThreadPool();
    /** what the network says, heard one thing at a time */
    private final ScheduledExecutorService line = Executors.newSingleThreadScheduledExecutor();
    private final AtomicLong held = new AtomicLong();
    /** where bodies wait, on their way in or out: files, so none is ever held whole here or crosses the bridge as a string */
    private final File bodies;
    /** the last POST's answer, gone at the next one: the page has read it by then (it sends one at a time) */
    private File answered;
    /** how long one left behind is kept */
    private static final long KEPT_MS = 10 * 60_000;
    /** whether a body over the cap was said already */
    private volatile boolean refusedSize;

    private ServerSocket server;
    private NsdManager.RegistrationListener said;
    private String saying;

    /** the requests handed to the page, waiting for its answer (none: refused), by number */
    private int asked;
    private final Map<Integer, CompletableFuture<File>> waiting = new HashMap<>();

    private NsdManager.DiscoveryListener finding;
    /** the devices on the network now, by id; and what each was last heard at (told again to a page loaded again) */
    private final Set<String> present = new HashSet<>();
    private final Map<String, List<String>> found = new HashMap<>();
    /** followed as their addresses change (Android 14 on), by id */
    private final Map<String, NsdManager.ServiceInfoCallback> followed = new HashMap<>();
    /** before it: to be looked up, one at a time, as Android asks */
    private final ArrayDeque<NsdServiceInfo> toResolve = new ArrayDeque<>();
    private boolean resolving;

    Devices(Context context, Tell page) {
        this.context = context;
        this.page = page;
        nsd = context.getSystemService(NsdManager.class);
        bodies = new File(context.getCacheDir(), "devices");
        sweep(0);
    }

    /** The bodies older than this, gone. */
    private void sweep(long age) {
        File[] old = bodies.listFiles(f -> System.currentTimeMillis() - f.lastModified() >= age);
        if (old != null) for (File f : old) drop(f);
    }

    private void drop(File f) {
        if (f != null && !f.delete() && f.exists()) page.note("clear what passed between your devices", new IOException("Could not delete " + f));
    }

    /** A new file for a body. */
    private File fresh() throws IOException {
        if (!bodies.isDirectory() && !bodies.mkdirs() && !bodies.isDirectory()) throw new IOException("Could not make " + bodies);
        sweep(KEPT_MS);
        return File.createTempFile("body", null, bodies);
    }

    // ---------- serve ----------
    /** Listen on the named port, or the next free one: the port. */
    synchronized int serve() throws IOException {
        if (server != null && !server.isClosed()) return server.getLocalPort();
        for (int p = PORT; ; p++) {
            ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress("0.0.0.0", p));
                server = s;
                lines.execute(() -> accept(s));
                return p;
            } catch (BindException e) {
                s.close();
                if (p >= PORT + TRIES) throw e;
            }
        }
    }

    private void accept(ServerSocket s) {
        while (true) {
            Socket c;
            try {
                c = s.accept();
            } catch (IOException e) {
                if (s.isClosed()) return;
                page.note("hear your other devices", e);
                closeQuietly(s);
                return;
            }
            lines.execute(() -> take(c));
        }
    }

    /** One request: read to the end of its head and its body (refused past the cap), handed to the page, answered, closed. */
    private void take(Socket c) {
        // one that trickles is let go
        var late = line.schedule(() -> closeQuietly(c), 2L * WAIT_MS, TimeUnit.MILLISECONDS);
        long reserved = 0;
        File body = null, answer = null;
        try (c) {
            c.setSoTimeout(WAIT_MS);
            InputStream in = c.getInputStream();
            OutputStream out = c.getOutputStream();
            String[] head = head(in);
            String[] first = head[0].split(" ");
            Map<String, String> headers = headers(head);
            long length = length(headers);
            if (length > CAP && !refusedSize) {
                refusedSize = true;
                page.problem("take in what your other device sent", new IOException("it is too large"));
            }
            if (first.length < 2 || length < 0 || length > CAP) {
                reply(out, 400, Map.of(), null);
                return;
            }
            if (held.addAndGet(reserved = length) > CAP) {
                reply(out, 400, Map.of(), null);
                return;
            }
            body = fresh();
            try (OutputStream to = new FileOutputStream(body)) {
                copy(in, to, length);
            }
            String path = first[1].split("\\?")[0];
            if (first[0].equals("GET") && path.equals("/window")) {
                answer = ask(path, body);
                if (answer == null) reply(out, 404, Map.of(), null);
                else reply(
                    out,
                    200,
                    Map.of(
                        "content-type",
                        "text/html; charset=utf-8",
                        "content-security-policy",
                        CSP,
                        "cache-control",
                        "no-store",
                        "x-content-type-options",
                        "nosniff"
                    ),
                    answer
                );
            } else if (
                // only a body sent as bytes: any other web page's POST would need a preflight, which no CORS answers
                first[0].equals("POST") && path.equals("/sync") && "application/octet-stream".equals(headers.get("content-type"))
            ) {
                // quiet: a body that does not open is refused with no word of why
                answer = ask(path, body);
                if (answer == null) reply(out, 400, Map.of(), null);
                else reply(out, 200, Map.of("content-type", "application/octet-stream"), answer);
            } else reply(out, 404, Map.of(), null);
        } catch (FileNotFoundException e) {
            page.note("take in what your other device sent", e);
        } catch (IOException e) {
            // quiet: the other device went away in the middle; it tries again by itself
        } finally {
            held.addAndGet(-reserved);
            late.cancel(false);
            drop(body);
            drop(answer);
        }
    }

    private static void reply(OutputStream out, int status, Map<String, String> headers, File body) throws IOException {
        String word = status == 200 ? "OK" : status == 404 ? "Not Found" : "Bad Request";
        long length = body == null ? 0 : body.length();
        StringBuilder h = new StringBuilder("HTTP/1.1 " + status + " " + word + "\r\ncontent-length: " + length + "\r\nconnection: close\r\n");
        headers.forEach((k, v) -> h.append(k).append(": ").append(v).append("\r\n"));
        out.write(h.append("\r\n").toString().getBytes(StandardCharsets.UTF_8));
        if (body != null) try (InputStream from = new FileInputStream(body)) {
            copy(from, out, length);
        }
        out.flush();
    }

    /** A request handed to the page, and its answer (null: refused, or not answered in time). */
    private File ask(String path, File body) {
        CompletableFuture<File> answer = new CompletableFuture<>();
        int n;
        synchronized (waiting) {
            n = ++asked;
            waiting.put(n, answer);
        }
        page.tell("request", new JSObject().put("n", n).put("path", path).put("file", body.getPath()));
        try {
            return answer.get(WAIT_MS, TimeUnit.MILLISECONDS);
        } catch (TimeoutException | ExecutionException e) {
            return null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } finally {
            synchronized (waiting) {
                waiting.remove(n);
            }
        }
    }

    /** The page's answer to request `n`, written to a file (null: refused). */
    void answer(int n, File body) {
        CompletableFuture<File> a;
        synchronized (waiting) {
            a = waiting.get(n);
        }
        // the one that asked deletes it; nobody waiting any more, it goes now
        if (a == null || !a.complete(body)) drop(body);
    }

    // ---------- reading HTTP, as far as these two routes need it ----------
    /** The lines of a head, up to the empty one. */
    private static String[] head(InputStream in) throws IOException {
        ByteArrayOutputStream got = new ByteArrayOutputStream();
        for (int end = 0; end < 4; ) {
            int b = in.read();
            if (b < 0 || got.size() > HEAD) throw new IOException("it is not a request or an answer");
            got.write(b);
            end = b == (end % 2 == 0 ? '\r' : '\n') ? end + 1 : b == '\r' ? 1 : 0;
        }
        return got.toString("UTF-8").trim().split("\r\n");
    }

    private static Map<String, String> headers(String[] head) {
        Map<String, String> out = new HashMap<>();
        for (int i = 1; i < head.length; i++) {
            int at = head[i].indexOf(':');
            if (at > 0) out.put(head[i].substring(0, at).toLowerCase(Locale.ROOT), head[i].substring(at + 1).trim());
        }
        return out;
    }

    /** What a head says its body's length is; 0 when it says none, -1 when that is no length. */
    private static long length(Map<String, String> headers) {
        String l = headers.getOrDefault("content-length", "0");
        return l.matches("\\d{1,18}") ? Long.parseLong(l) : -1;
    }

    private static void copy(InputStream in, OutputStream out, long length) throws IOException {
        byte[] some = new byte[1 << 16];
        for (long at = 0; at < length; ) {
            int n = in.read(some, 0, (int) Math.min(some.length, length - at));
            if (n < 0) throw new IOException("it ended after " + at + " of " + length + " bytes");
            out.write(some, 0, n);
            at += n;
        }
    }

    // ---------- say and find ----------
    /** What the system calls this device, its kind, and where it can be called (`port` 0: nowhere, as the network is not allowed). */
    JSObject me(int port) {
        String name = Settings.Global.getString(context.getContentResolver(), Settings.Global.DEVICE_NAME);
        boolean tablet = context.getResources().getConfiguration().smallestScreenWidthDp >= 600;
        JSArray addresses = new JSArray();
        if (port > 0) for (String ip : ipv4s()) addresses.put(ip + ":" + port);
        return new JSObject()
            .put("name", name == null || name.isEmpty() ? Build.MODEL : name)
            .put("kind", tablet ? "tablet" : "phone")
            .put("addresses", addresses);
    }

    /** Say this device is here (listening first). */
    synchronized JSObject say(String id, int v) throws IOException {
        int port = serve();
        String now = id + ":" + v + ":" + port;
        if (!now.equals(saying)) {
            hush();
            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceName(id);
            info.setServiceType(TYPE);
            info.setPort(port);
            info.setAttribute("v", String.valueOf(v));
            said = new NsdManager.RegistrationListener() {
                @Override
                public void onRegistrationFailed(NsdServiceInfo s, int code) {
                    synchronized (Devices.this) {
                        // said again the next time the app is in front
                        said = null;
                        saying = null;
                    }
                    page.note("say this device is here", new IOException("Android could not say so (" + code + ")"));
                }

                @Override
                public void onUnregistrationFailed(NsdServiceInfo s, int code) {}

                @Override
                public void onServiceRegistered(NsdServiceInfo s) {}

                @Override
                public void onServiceUnregistered(NsdServiceInfo s) {}
            };
            nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, said);
            saying = now;
        }
        return me(port);
    }

    private void hush() {
        if (said != null) nsd.unregisterService(said);
        said = null;
        saying = null;
    }

    /** This device's IPv4 addresses on its Wi-Fi, its own hotspot and Ethernet (not the cellular network, a VPN or its loopback). */
    private List<String> ipv4s() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface i : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!i.isUp() || !i.getName().matches("(wlan|swlan|ap|eth).*")) continue;
                for (InetAddress a : Collections.list(i.getInetAddresses()))
                    if (a instanceof Inet4Address && !a.isLinkLocalAddress()) out.add(a.getHostAddress());
            }
        } catch (IOException e) {
            page.note("read this device’s addresses", e);
        }
        return out;
    }

    /** Look for the others, once asked; a page loaded again is told of each already found. */
    void find() {
        line.execute(() -> {
            if (finding == null) browse();
            else found.forEach(this::tellFound);
        });
    }

    private void browse() {
        finding = new NsdManager.DiscoveryListener() {
            @Override
            public void onStartDiscoveryFailed(String type, int code) {
                line.execute(() -> finding = null);
                page.note("look for your other devices", new IOException("Android could not look (" + code + ")"));
            }

            @Override
            public void onStopDiscoveryFailed(String type, int code) {}

            @Override
            public void onDiscoveryStarted(String type) {}

            @Override
            public void onDiscoveryStopped(String type) {}

            @Override
            public void onServiceFound(NsdServiceInfo s) {
                line.execute(() -> {
                    present.add(s.getServiceName());
                    resolve(s);
                });
            }

            @Override
            public void onServiceLost(NsdServiceInfo s) {
                line.execute(() -> gone(s.getServiceName()));
            }
        };
        nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, finding);
    }

    /** A device gone from the network is found with no address: it is absent until it says it is here again. */
    private void gone(String id) {
        present.remove(id);
        found.remove(id);
        if (Build.VERSION.SDK_INT >= 34) {
            NsdManager.ServiceInfoCallback f = followed.remove(id);
            if (f != null) nsd.unregisterServiceInfoCallback(f);
        }
        tellFound(id, List.of());
    }

    private void tellFound(String id, List<String> addresses) {
        JSArray a = new JSArray();
        addresses.forEach(a::put);
        page.tell("found", new JSObject().put("id", id).put("addresses", a));
    }

    private void at(String id, List<InetAddress> hosts, int port) {
        List<String> addresses = new ArrayList<>();
        for (InetAddress h : hosts) if (h instanceof Inet4Address) addresses.add(h.getHostAddress() + ":" + port);
        // a look-up finished after the device is gone does not bring it back
        if (addresses.isEmpty() || !present.contains(id) || addresses.equals(found.get(id))) return;
        found.put(id, addresses);
        tellFound(id, addresses);
    }

    /** Where a device found can be called. */
    private void resolve(NsdServiceInfo s) {
        String id = s.getServiceName();
        if (Build.VERSION.SDK_INT >= 34) {
            if (followed.containsKey(id)) return;
            NsdManager.ServiceInfoCallback f = new NsdManager.ServiceInfoCallback() {
                @Override
                public void onServiceInfoCallbackRegistrationFailed(int code) {
                    followed.remove(id);
                    page.note("ask where a device is", new IOException("Android could not ask (" + code + ")"));
                }

                @Override
                public void onServiceUpdated(NsdServiceInfo now) {
                    at(id, now.getHostAddresses(), now.getPort());
                }

                @Override
                public void onServiceLost() {}

                @Override
                public void onServiceInfoCallbackUnregistered() {}
            };
            followed.put(id, f);
            nsd.registerServiceInfoCallback(s, line, f);
        } else {
            toResolve.add(s);
            resolveNext();
        }
    }

    @SuppressWarnings("deprecation") // the only way before Android 14
    private void resolveNext() {
        if (resolving || toResolve.isEmpty()) return;
        resolving = true;
        nsd.resolveService(
            toResolve.remove(),
            new NsdManager.ResolveListener() {
                @Override
                public void onResolveFailed(NsdServiceInfo s, int code) {
                    // quiet: it went away before it was asked; it is found again when it is back
                    line.execute(this::next);
                }

                @Override
                public void onServiceResolved(NsdServiceInfo s) {
                    line.execute(() -> {
                        at(s.getServiceName(), s.getHost() == null ? List.of() : List.of(s.getHost()), s.getPort());
                        next();
                    });
                }

                private void next() {
                    resolving = false;
                    resolveNext();
                }
            }
        );
    }

    // ---------- post ----------
    /** POST a body to another device's /sync (an address: IPv4 and port), and its answer (refused past the cap). */
    File post(String address, File body) throws IOException {
        if (address == null || !ADDRESS.matcher(address).matches()) throw new IOException("not an address");
        synchronized (this) {
            drop(answered);
            answered = null;
        }
        String[] at = address.split(":");
        try (Socket c = new Socket()) {
            try {
                c.connect(new InetSocketAddress(at[0], Integer.parseInt(at[1])), CONNECT_MS);
            } catch (IOException | IllegalArgumentException e) {
                throw new IOException("it is not there", e);
            }
            c.setSoTimeout(WAIT_MS);
            OutputStream out = c.getOutputStream();
            // 1.0, so the answer comes whole and not in chunks
            out.write(
                ("POST /sync HTTP/1.0\r\nhost: " +
                    address +
                    "\r\ncontent-type: application/octet-stream\r\ncontent-length: " +
                    body.length() +
                    "\r\nconnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8)
            );
            try (InputStream from = new FileInputStream(body)) {
                copy(from, out, body.length());
            }
            out.flush();
            InputStream in = c.getInputStream();
            String[] head = head(in);
            String[] first = head[0].split(" ");
            if (first.length < 2 || !first[1].equals("200")) throw new IOException("it answered " + head[0]);
            Map<String, String> headers = headers(head);
            long length = headers.containsKey("content-length") ? length(headers) : -1;
            if (headers.containsKey("content-length") && (length < 0 || length > CAP)) throw new IOException("too large");
            File back = fresh();
            boolean whole = false;
            try (OutputStream to = new FileOutputStream(back)) {
                if (length >= 0) copy(in, to, length);
                else {
                    byte[] some = new byte[1 << 16];
                    long got = 0;
                    for (int n; (n = in.read(some)) >= 0; ) {
                        if ((got += n) > CAP) throw new IOException("too large");
                        to.write(some, 0, n);
                    }
                }
                whole = true;
                synchronized (this) {
                    answered = back;
                }
                return back;
            } finally {
                if (!whole) drop(back);
            }
        } catch (SocketTimeoutException e) {
            throw new IOException("it did not answer", e);
        }
    }

    /** A call to do off the main thread, where the network may not be touched. */
    void run(Runnable r) {
        lines.execute(r);
    }

    /**
     * The app is out of sight and plays nothing: Android may freeze it at any moment, and a device
     * calling it then would wait for an answer that never comes. So it is absent until it says again
     * that it is here (the page does, coming to the front); a request being answered is answered.
     */
    synchronized void rest() {
        hush();
        if (server != null) closeQuietly(server);
        server = null;
        // looking stops too: the page asks again coming to the front
        line.execute(() -> {
            if (finding != null) nsd.stopServiceDiscovery(finding);
            finding = null;
            toResolve.clear();
            if (Build.VERSION.SDK_INT >= 34) for (NsdManager.ServiceInfoCallback f : new ArrayList<>(followed.values())) nsd.unregisterServiceInfoCallback(f);
            followed.clear();
            present.clear();
            found.clear();
        });
    }

    /** The page is gone: nothing answers here any more. */
    synchronized void close() {
        rest();
        lines.shutdown();
        line.shutdown();
    }

    private static void closeQuietly(java.io.Closeable c) {
        try {
            c.close();
        } catch (IOException e) {
            // quiet: it is being let go, and there is nothing more to do with it
        }
    }
}
