"""Entrypoint for the Laya decision HTTP server inside Cloudflare Containers."""

from laya.serve import main


if __name__ == '__main__':
    main()
