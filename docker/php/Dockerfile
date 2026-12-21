FROM php:8.3-apache

RUN apt-get update \
    && apt-get install -y --no-install-recommends default-mysql-client \
    && rm -rf /var/lib/apt/lists/* \
    && docker-php-ext-install pdo_mysql \
    && a2enmod rewrite headers \
    && sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
    && sed -ri -e 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf

ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
ENV ARION_ENV_FILE=/var/www/html/.env
ENV ARION_BACKUP_PATH=/var/backups/arion

RUN mkdir -p /var/backups/arion /var/www/html/public/uploads \
    && chown -R www-data:www-data /var/backups/arion /var/www/html/public/uploads \
    && echo "ServerName localhost" >> /etc/apache2/apache2.conf

COPY entrypoint.sh /usr/local/bin/arion-entrypoint
RUN chmod +x /usr/local/bin/arion-entrypoint

WORKDIR /var/www/html
EXPOSE 80
ENTRYPOINT ["arion-entrypoint"]
CMD ["apache2-foreground"]
