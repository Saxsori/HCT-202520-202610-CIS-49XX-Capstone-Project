### Capstone Project

The stack runs from `docker-compose.prod.yml` using `.env.prod`. Before the first run, copy the example file and fill it with your own values:
``` bash
cp .env.prod.example .env.prod
```
If `.env.prod` is missing, `./run` tells you to do this and waits until the file exists.


To build and start the stack (foreground)
``` bash
./run
```

To build and start the stack (background)
``` bash
./run -d
```

To stop the stack (keeps volumes and images)
``` bash
./run down
```

To launch the full test (setup + send + verify)
``` bash
./run e2e
```

To send + verify only in the e2e test
``` bash
./run skip-setup
```

To re-verify the last run
``` bash
./run verify
```

To remove the stack, its volumes (DB / Influx data) and all built images
(`docker compose down -v --rmi all`). This is destructive.
``` bash
./run clean
```

To remove the e2e container and image only
``` bash
./run clean -e
```

To remove everything: e2e container and image, `sim_household_*` containers, the simulator image, and the stack with its volumes and images
``` bash
./run clean -f
```

By default the script uses `sudo docker`. If you are root or in the `docker` group, run it with plain docker:
``` bash
DOCKER=docker ./run
```