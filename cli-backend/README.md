# CastKit CLI Backend

This is the scaffolding tool for producing new CastKit mini-app projects. 

## Structure

- `bin/cli.js`: Contains the executable Node script that drives `create-castkit-app`.
- `template/`: The source directory containing the Next.js mini-app template. The CLI will duplicate this directory for new applications.

## Usage

You can run the CLI locally to test scaffolding:

```bash
cd cli-backend/
node ./bin/cli.js <project-directory>
```

For example:
```bash
node ./bin/cli.js my-new-app
```

This will instantiate a new mini-app based on `template/` and automatically install dependencies.

## Making CLI Globally Executable

To use the `create-castkit-app` command globally on your machine during development:

```bash
cd cli-backend/
npm link
```

After linking, you can invoke the CLI from anywhere:

```bash
create-castkit-app my-new-app
```

## Mini-App Verification

To verify that the generated mini-app works, simply scaffold it and start its development server:

```bash
cd my-new-app
npm run dev
```

Visit `http://localhost:3000` to see the CastKit SDK connecting properly.
