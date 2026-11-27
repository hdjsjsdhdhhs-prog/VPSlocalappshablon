#!/usr/bin/env bash
# Independent, encrypted copy of the Vault ROOT KEY (pgsodium_root.key) with SHA-256 checksums.
# Losing this key makes every Vault secret (shop Telegram bot tokens) permanently undecryptable.
#
#   vault-key-backup.sh keygen   create the age key pair (recipient on the server; IDENTITY is printed to a file you
#                                must move OFF the server and then delete from the server - never committed)
#   vault-key-backup.sh backup   write backup/vault-key/pgsodium_root.key.<ts>.age + .sha256 (hashes only, no key)
#   vault-key-backup.sh verify <file.age> <identity.txt>   decrypt and compare the SHA-256 with the recorded one
#
# The plaintext key is never written to disk: it is piped straight into `age`.
set -euo pipefail
ROOT=/opt/vpslocalappshablon
BK=$ROOT/backup
KD=$BK/vault-key
mkdir -p "$KD" "$BK/keys"; chmod 700 "$BK" "$KD" "$BK/keys"
REC="$BK/keys/backup.age.recipient"
CT=vpslocalappshablon-db
KEYPATH=/etc/postgresql-custom/pgsodium_root.key

case "${1:-}" in
  keygen)
    [ ! -f "$REC" ] || { echo "recipient already exists ($REC): refusing to overwrite"; exit 1; }
    umask 077
    age-keygen -o "$BK/keys/backup.age.identity.TEMP" 2>"$BK/keys/.keygen.out"
    grep -o 'age1[a-z0-9]*' "$BK/keys/.keygen.out" | head -1 > "$REC"
    rm -f "$BK/keys/.keygen.out"
    echo "recipient: $(cat "$REC")"
    echo "IDENTITY (private) file: $BK/keys/backup.age.identity.TEMP -> copy it off the server, then shred -u it"
    ;;
  backup)
    [ -s "$REC" ] || { echo "no recipient: run keygen first"; exit 1; }
    ts=$(date -u +%Y%m%dT%H%M%SZ)
    out="$KD/pgsodium_root.key.$ts.age"
    # hash of the plaintext key (hash only is stored) computed in the same stream as the encryption
    plain_sha=$(docker exec "$CT" sh -c "cat $KEYPATH" | tee >(age -r "$(cat "$REC")" -o "$out") | sha256sum | cut -d' ' -f1)
    sleep 1
    enc_sha=$(sha256sum "$out" | cut -d' ' -f1)
    printf 'created_utc=%s\nplaintext_key_sha256=%s\nage_file=%s\nage_file_sha256=%s\n' "$ts" "$plain_sha" "$(basename "$out")" "$enc_sha" > "$out.sha256"
    chmod 600 "$out" "$out.sha256"
    echo "wrote $out"; cat "$out.sha256"
    ;;
  verify)
    f="$2"; id="$3"
    want=$(grep '^plaintext_key_sha256=' "$f.sha256" | cut -d= -f2)
    got=$(age -d -i "$id" "$f" | sha256sum | cut -d' ' -f1)
    [ "$want" = "$got" ] && echo "VERIFY OK (sha256 $got)" || { echo "VERIFY FAILED"; exit 1; }
    ;;
  *) echo "usage: $0 keygen|backup|verify"; exit 2;;
esac
