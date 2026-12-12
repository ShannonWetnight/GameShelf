# Required network library boundaries

GameShelf keeps SMB, NFS, SFTP, WebDAV, FTP, and FTPS available. Each direct source
requires a server-enforced namespace for the intended library and a link/alias
policy that preserves game boundaries. Read-only credentials prevent writes;
namespace and link restrictions prevent unintended reads. Neither replaces the
other. Treat the server and its administrator as trusted.

## Configure before connecting

1. Give GameShelf a dedicated read-only identity or client/export policy. Limit
   its filesystem permissions to approved library contents, including directory
   traversal permissions. Do not grant it access to unrelated shares or siblings.
2. Expose the intended library as the share/export/jail/virtual root. Selecting a
   subfolder of a larger exposed tree in GameShelf does not create a sandbox.
3. Disable links, junctions, reparse points, referrals, and server aliases that
   lead outside the library or into another game's files. This matters when
   profiles have different game/library access. Avoid hard links or bind aliases
   to private data too: an alias presented as a regular file is indistinguishable
   to these clients. Maintain this policy when changing files or server settings.
4. In setup or Library Sources, enter the connection details, then check the box
   confirming the server limits access to this library and blocks links and aliases
   to other folders or games. Test and save the location. In Library Sources,
   also save the source list.

Confirmation is an operator attestation. The backend blocks unconfirmed sources
before credential helper processes, key discovery, connector slots, listings,
health checks, or file reads. It does not remotely inspect ACLs or prove a server
policy. An incorrectly confirmed server can still expose files. A successful
connection test means readable, not contained.

All direct-source configurations must meet this contract, including those created
through the API. The confirmation is `serverBoundaryConfirmed: true` on a source;
it is not a new privilege and does not bypass owner/member or Family Controls
checks. Only authorize it after configuring the server. It is never inferred from
a successful read, read-only connector commands, or a container's mount options.

## Protocol configuration

| Protocol | Required server configuration |
| --- | --- |
| SMB | A dedicated share rooted at the library, limited account ACLs, read-only share/account access, and a policy blocking symlink/reparse/referral escapes and cross-game aliases. |
| NFS | A dedicated export for the library, read-only client/export access, appropriate UID/GID mapping, and restricted access to other exports. Remove disallowed links/aliases and prevent their introduction. Validate the actual server and NFS version. |
| SFTP | An account jailed at the library rather than a parent folder, with read-only filesystem permissions and no disallowed links/aliases. Pin the server key. Denying creation of new symlinks alone does not stop reads through existing links. |
| WebDAV | A virtual root backed by an actual filesystem/permission boundary, read-only authorization, and blocked out-of-root/cross-game aliases. Hiding symlinks in PROPFIND listings alone is insufficient: direct GET must enforce the boundary too. |
| FTP / FTPS | A library-rooted filesystem jail, read-only account permissions, and a policy against disallowed aliases. Test direct RETR as well as listings. FTPS encrypts transport; it does not create a filesystem boundary. |

For a Samba server, a dedicated share can start with:

```ini
[gameshelf]
path = /srv/gameshelf-library
valid users = gameshelf-reader
read only = yes
wide links = no
follow symlinks = no
```

Also restrict `gameshelf-reader` at the filesystem/other-share level. `wide links
= no` alone still permits links to siblings inside a larger share. Disabling all
symlink following prevents intentional link-based collections; expose approved
files through a dedicated server-managed tree instead. On Windows/NAS servers,
review the platform's ACL, junction, reparse-point, DFS/referral, and alias policy.

For SFTP, OpenSSH's jail root must satisfy its ownership rules. A read-only
internal-sftp configuration or denial of symlink creation is useful, but does
not by itself remove existing links or private aliases. For web/FTP servers,
use their real process/filesystem jail or equivalent access control, not just a
listing filter or display path. Configuration syntax differs by server; verify
both enumeration and direct reads after applying it.

If a server cannot enforce these conditions, use a host-managed read-only mount
as a local library and validate its namespace. GameShelf's local `os.OpenRoot`
checks protect against local path/symlink escapes; server-resolved aliases and
host bind mounts still depend on the host/server's namespace policy.

## Upgrades, changes, and recovery

Existing saved sources have no confirmation and pause until reviewed. Their
cached catalogs can remain visible offline; uncached artwork and downloads wait
for confirmation, successful reconnection, and refresh. Existing local uploads
remain available through their existing access rules. Folder-cover cache keys
now include the indexed location/account identity; old cached folder covers may
need refetching after upgrade. Source IDs alone cannot authorize reads from a
changed endpoint or account, even for an in-flight request with an old entry.

The Network editor clears confirmation when connection type, location, account,
password, domain, NFS identity, or version changes. A display-name edit retains it.
Reconfirm after any out-of-band ACL/share/jail/link-policy change too; GameShelf
cannot detect that change automatically. API callers must make the same review
when submitting changed connection details.

Server-settings exports omit confirmation. Restore ignores even a hand-edited
archive's confirmation, including on an already configured server, so a backup
cannot authorize a different deployment. Passwords still need reentry under the
existing backup rules. A complete host-controlled data-volume copy preserves
local configuration; review server policy before starting it on another host.

## Verification and limits

Run both isolated fixture modes:

```sh
python3 scripts/network-containment.py gameshelf:candidate --report reports/network-containment.json
python3 scripts/network-containment.py gameshelf:candidate --server-boundary --report reports/network-server-boundary.json
```

The first intentionally exposes a larger server tree and characterizes remaining
client limits. Its known `outside_content: true` outcomes must never be described
as containment passes. It deliberately supplies an operator confirmation to
exercise those limits; no real server or user data is involved.

The second restricts the fixture servers to `/fixture/Library`, with private
marker files in `/fixture/Outside`. SMB uses a dedicated share with symlink
following disabled; SFTP and FTPS use library-rooted jails; WebDAV and FTP run
inside a real filesystem jail; NFS exposes only the library export. It tests
ordinary reads, forbidden links, post-index file/parent/game replacements,
artwork, ZIPs, Playlists, directory expansion, and active-stream replacement.
It must reject outside-marker disclosure rather than merely record it.

The server fixture uses disposable tmpfs and isolated networking. Its jailed
web/FTP processes execute fixture-only binaries from that tmpfs; the application
container remains unprivileged with a read-only root and dropped capabilities.
No production library or credentials are accepted by these scripts.

These fixtures validate these server configurations and stable replacement
scenarios. They do not certify every server, NFSv4 behavior, hostile server
responses, immutable snapshots, or immunity to concurrent in-place writes and
every lookup/open race. Keep the [protocol review](remote-containment.md) and
the broader roadmap review open for those cases. Client handle-relative/no-follow
work can strengthen individual backends without replacing server restrictions.

Local verification on 2026-11-30 passed both six-protocol modes. The dedicated
server-boundary report contained no outside-marker disclosures; the deliberately
uncontained report still recorded disclosures and is characterization only.
Reports are generated under ignored `reports/`, not shipped with the application.
The application Go tests, affected browser suites, and Linux Python checks also
passed; vulnerability scans and the complete Edge CI workflow were not rerun.
