# Multi-stage build for the Storefront (issue #11). The built SPA calls Kratos and
# the gateway directly from the browser on the gatehouse.test subdomains (see
# gatehouse-endpoints.ts and README.md "Run locally") — this image only needs to
# serve the static bundle, no reverse proxy or server-side config.
FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
# Use the npm version from package.json's packageManager: the one bundled with Node can
# be older than the one that wrote package-lock.json, and `npm ci` then rejects it.
RUN npm install -g "$(node -p "require('./package.json').packageManager")" \
    && npm ci

COPY . .
RUN npm run build -- --configuration production

# The bundled libraries' licenses require their text to travel with the code. Angular
# writes it next to browser/, not into it, and covers only the JavaScript libraries, so
# add Tailwind CSS, whose code ends up in the stylesheet. Served at /3rdpartylicenses.txt.
RUN { cat dist/Storefront/3rdpartylicenses.txt \
    && printf '\nPackage: tailwindcss\nLicense: "MIT"\n\n' \
    && cat node_modules/tailwindcss/LICENSE; } \
    > dist/Storefront/browser/3rdpartylicenses.txt

FROM nginx:1.27-alpine AS final
COPY --from=build /app/dist/Storefront/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
