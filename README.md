### Capstone Project

To Start the dev stack (foreground)
``` bash
./run dev
```

To Start the dev stack (background)
``` bash
./run dev -d
```

To Stop the dev stack
``` bash
./run down
```

To Launch full test (setup + send + verify)
``` bash
./run e2e
```

To send + verify only in e2e test
``` bash
./run skip-setup
```

To re-verify the last run
``` bash
./run verify
```

To Remove dev + e2e containers and built images

``` bash
./run clean
```

To Wipe compose volumes (DB / Influx data)

``` bash
./run clean -v
```

