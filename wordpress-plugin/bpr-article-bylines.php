<?php
/**
 * Plugin Name: BPR Article Bylines
 * Description: Exposes published post bylines and author archives through the REST API.
 * Version: 1.1.0
 */

defined( 'ABSPATH' ) || exit;

function bpr_rest_get_article_author_names( $data ) {
    $post = get_post( $data['id'] );
    if ( ! $post || 'publish' !== $post->post_status || post_password_required( $post ) || ! function_exists( 'get_coauthors' ) ) {
        return array();
    }

    $names = array();
    foreach ( get_coauthors( $post->ID ) as $author ) {
        $name = trim( (string) $author->display_name );
        if ( '' !== $name ) {
            $names[] = $name;
        }
    }

    return $names;
}

function bpr_register_article_author_names() {
    register_rest_field( 'post', 'bpr_author_names', array(
        'get_callback' => 'bpr_rest_get_article_author_names',
        'schema'       => array(
            'type'     => 'array',
            'items'    => array( 'type' => 'string' ),
            'context'  => array( 'view' ),
            'readonly' => true,
        ),
    ) );
}
add_action( 'rest_api_init', 'bpr_register_article_author_names' );

function bpr_register_author_archive() {
    register_rest_route( 'bpr/v1', '/authors/(?P<slug>[^/]+)', array(
        'methods'             => WP_REST_Server::READABLE,
        'permission_callback' => '__return_true',
        'callback'            => function ( $request ) {
            global $coauthors_plus;
            $slug = sanitize_title( $request['slug'] );
            $author = $coauthors_plus ? $coauthors_plus->get_coauthor_by( 'user_nicename', $slug ) : false;
            $author = $author ?: get_user_by( 'slug', $slug );
            if ( ! $author || ! get_posts( array(
                'author_name'      => $slug,
                'post_status'      => 'publish',
                'has_password'     => false,
                'fields'           => 'ids',
                'numberposts'      => 1,
                'suppress_filters' => false,
            ) ) ) {
                return new WP_Error( 'bpr_author_not_found', 'Author not found.', array( 'status' => 404 ) );
            }
            return array( 'name' => $author->display_name );
        },
    ) );
}
add_action( 'rest_api_init', 'bpr_register_author_archive' );

add_filter( 'rest_post_collection_params', function ( $params ) {
    $params['bpr_author_slug'] = array( 'type' => 'string', 'minLength' => 1 );
    return $params;
} );

add_filter( 'rest_post_query', function ( $args, $request ) {
    if ( isset( $request['bpr_author_slug'] ) ) {
        // Use the same author query as the WordPress archive, including Co-Authors Plus credits.
        $args['author_name'] = sanitize_title( $request['bpr_author_slug'] );
        if ( '' === $args['author_name'] ) {
            $args['post__in'] = array( 0 );
        }
    }
    return $args;
}, 10, 2 );
